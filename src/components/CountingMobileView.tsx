import React, { useState, useEffect, useMemo } from 'react';
import {
  Camera,
  CheckCircle2,
  AlertTriangle,
  Save,
  Send,
  Search,
  RefreshCw,
  Plus,
  Minus,
  History,
  MapPin,
  PackageCheck,
  ShieldAlert,
  Clock,
  ChevronLeft,
  ClipboardList,
  Download,
  Eye,
  X,
  ScanBarcode,
  FileSpreadsheet,
  CalendarPlus,
  Truck,
  Layers,
  PackagePlus,
} from 'lucide-react';
import {
  CountingTransactionRecord,
  DccAssignmentRecord,
  DccScheduleRequestRecord,
  MsltcStatus,
  OfficialRole,
  SlocMatchStatus,
} from '../types';
import { apiFetch } from '../utils/dccApi';
import {
  computeCountingFormula,
  evaluateWmsShelfLife,
  getJakartaDateString,
  WmsStockContext,
} from '../utils/rolePermissions';
import { BAD_STOCK_REASONS, UNMATCH_SLOC_REASONS } from '../utils/slocDecoder';
import { CameraEvidenceModal } from './CameraEvidenceModal';
import { ProductImage } from './ProductImage';
import {
  exportCountingToExcel,
  formatWibTimestamp,
  parseFraudFlags,
} from '../utils/appsheetSync';
import { triggerErrorHaptic, triggerSuccessHaptic } from '../utils/haptics';
import { normalizeRole, OFFICIAL_ROLES } from '../utils/rolePermissions';

interface CountingMobileViewProps {
  hubCode: string;
  userRole: OfficialRole;
  userName: string;
  onSwitchWmsMode?: (mode: 'INBOUND' | 'PUTAWAY' | 'REPLENISH') => void;
}

const GAP_MINUS_REASONS = [
  'Barang hilang / selisih kurang fisik (LDP)',
  'Selisih Sales / Sedang picking kurir belum sync',
  'Barang ditemukan di rak sebelah (Salah taruh / Creeping)',
  'Barang rusak / Near ED dipisah ke karantina',
  'Salah potong / selisih UOM pack vs pcs',
];

const GAP_PLUS_REASONS = [
  'Surplus fisik dari batch / PO inbound sebelumnya (LBH)',
  'Barang dari rak sebelah masuk ke SLOC ini (Salah taruh)',
  'Barang retur / batal picking belum tercatat sistem',
  'Carryover opname sebelumnya / Double putaway',
  'Selisih UOM / Konversi karton ke pcs',
];

export const CountingMobileView: React.FC<CountingMobileViewProps> = ({
  hubCode,
  userRole,
  userName,
  onSwitchWmsMode,
}) => {
  const [assignments, setAssignments] = useState<DccAssignmentRecord[]>([]);
  const [selectedAsg, setSelectedAsg] = useState<DccAssignmentRecord | null>(null);
  const [historyTx, setHistoryTx] = useState<CountingTransactionRecord[]>([]);
  const [allMyResults, setAllMyResults] = useState<CountingTransactionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Segmented operational tabs: Belum Dihitung | Sudah Dihitung | Hasil & Validasi TA
  const [viewMode, setViewMode] = useState<'ACTIVE' | 'COMPLETED' | 'VALIDATION'>('ACTIVE');
  const [search, setSearch] = useState('');
  const [validationFilter, setValidationFilter] = useState<'ALL' | 'GAP' | 'MATCH' | 'TA_PENDING' | 'TA_APPROVED' | 'TA_RECOUNT'>('ALL');
  const [previewEvidenceTx, setPreviewEvidenceTx] = useState<CountingTransactionRecord | null>(null);

  // Counting form inputs
  const [fisikGood, setFisikGood] = useState<number>(0);
  const [fisikBad, setFisikBad] = useState<number>(0);
  const [salesQty, setSalesQty] = useState<number>(0);
  const [slocActual, setSlocActual] = useState<string>('');
  const [slocMatchStatus, setSlocMatchStatus] = useState<SlocMatchStatus>('Match');
  const [unmatchReason, setUnmatchReason] = useState<string>('');
  const [batchCode, setBatchCode] = useState<string>('');
  const [expiredDate, setExpiredDate] = useState<string>('');
  const [wmsContext, setWmsContext] = useState<WmsStockContext>('GENERAL');
  const [msltcStatus, setMsltcStatus] = useState<MsltcStatus>('SKU Aman');
  const [badStockReason, setBadStockReason] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [evidenceUrl, setEvidenceUrl] = useState<string>('');

  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerStatus, setScannerStatus] = useState<string>('');
  const [manualScanCode, setManualScanCode] = useState<string>('');
  const scanVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const [openedAtIso, setOpenedAtIso] = useState<string | null>(null);
  const [geoLocation, setGeoLocation] = useState<string>('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [shakeForm, setShakeForm] = useState(false);

  const triggerInputError = (text: string, type: 'error' | 'warning' = 'error') => {
    setNotice({ type, text });
    setShakeForm(true);
    triggerErrorHaptic();
    setTimeout(() => setShakeForm(false), 420);
  };

  // Req Schedule to Leader state
  const [isReqScheduleOpen, setIsReqScheduleOpen] = useState(false);
  const [myScheduleRequests, setMyScheduleRequests] = useState<DccScheduleRequestRecord[]>([]);
  const [reqDate, setReqDate] = useState(getJakartaDateString());
  const [reqShift, setReqShift] = useState('Shift Pagi');
  const [reqMpRole, setReqMpRole] = useState<'ic' | 'qa'>(userRole === 'qa' ? 'qa' : 'ic');
  const [reqProductFilter, setReqProductFilter] = useState<string>(userRole === 'qa' ? 'ALL' : 'DRY');
  const [reqSelectionMode, setReqSelectionMode] = useState<'RANDOM' | 'MANUAL'>('RANDOM');
  const [reqCount, setReqCount] = useState<number>(100);
  const [reqManualSkus, setReqManualSkus] = useState('');
  const [reqNotes, setReqNotes] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  const isFieldCounter =
    userRole === 'ic' ||
    userRole === 'qa' ||
    userRole === 'super_admin' ||
    userRole === 'leader_hub';

  const loadAssignments = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ assignments: DccAssignmentRecord[] }>(
        `/api/dcc/assignments?hubCode=${hubCode || 'JBG'}`
      );
      const list = res.assignments || [];
      setAssignments(list);
      if (selectedAsg) {
        const refreshed = list.find((a) => a.assignmentId === selectedAsg.assignmentId);
        if (refreshed) setSelectedAsg(refreshed);
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal memuat daftar tugas counting.' });
    } finally {
      setLoading(false);
    }
  };

  const loadMyCountingResults = async () => {
    setResultsLoading(true);
    try {
      const res = await apiFetch<{ transactions: CountingTransactionRecord[] }>(
        `/api/dcc/counting?hubCode=${hubCode || 'JBG'}`
      );
      setAllMyResults((res.transactions || []).filter((t) => !t.isDraft));
    } catch {
      setAllMyResults([]);
    } finally {
      setResultsLoading(false);
    }
  };

  const loadHistoryForAssignment = async (assignmentId: string) => {
    setHistoryLoading(true);
    try {
      const res = await apiFetch<{ transactions: CountingTransactionRecord[] }>(
        `/api/dcc/counting?assignmentId=${encodeURIComponent(assignmentId)}&hubCode=${hubCode || 'JBG'}`
      );
      setHistoryTx(res.transactions || []);
    } catch {
      setHistoryTx([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const loadScheduleRequests = async () => {
    try {
      const res = await apiFetch<{ requests: DccScheduleRequestRecord[] }>(
        `/api/dcc/schedule-requests?hubCode=${hubCode || 'JBG'}`
      );
      setMyScheduleRequests(res.requests || []);
    } catch {
      setMyScheduleRequests([]);
    }
  };

  const refreshAll = async () => {
    await Promise.all([loadAssignments(), loadMyCountingResults(), loadScheduleRequests()]);
  };

  useEffect(() => {
    refreshAll();
  }, [hubCode]);

  const handleSubmitScheduleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReq(true);
    setNotice(null);
    try {
      const parsedSkus =
        reqSelectionMode === 'MANUAL'
          ? reqManualSkus
              .split(/[\s,;]+/)
              .map((s) => s.trim().toUpperCase())
              .filter(Boolean)
          : [];
      if (reqSelectionMode === 'MANUAL' && parsedSkus.length === 0) {
        triggerInputError('Isi minimal 1 kode SKU untuk mode Manual SKU.');
        setSubmittingReq(false);
        return;
      }

      const finalMpRole = userRole === 'ic' ? 'ic' : userRole === 'qa' ? 'qa' : reqMpRole;
      const res = await apiFetch<{ request: DccScheduleRequestRecord }>('/api/dcc/schedule-requests', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          mpRole: finalMpRole,
          requestedDate: reqDate,
          shiftName: reqShift,
          productTypeFilter: finalMpRole === 'ic' ? 'DRY' : reqProductFilter,
          requestedCount: reqSelectionMode === 'MANUAL' ? parsedSkus.length : Math.min(5000, Math.max(1, reqCount)),
          selectionMode: reqSelectionMode,
          skus: parsedSkus,
          notes: reqNotes.trim(),
        }),
      });
      setIsReqScheduleOpen(false);
      setReqManualSkus('');
      setReqNotes('');
      triggerSuccessHaptic();
      setNotice({
        type: 'success',
        text: `Req Schedule ${res.request.requestId} terkirim ke Leader HUB (${res.request.requestedCount} SKU · ${res.request.selectionMode})!`,
      });
      await loadScheduleRequests();
    } catch (err: any) {
      triggerInputError(err.message || 'Gagal mengirim Req Schedule.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const selectAssignment = (asg: DccAssignmentRecord) => {
    setSelectedAsg(asg);
    setOpenedAtIso(new Date().toISOString());
    setGeoLocation('');
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGeoLocation(`${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`);
        },
        () => {},
        { enableHighAccuracy: false, timeout: 4000, maximumAge: 60000 }
      );
    }
    setFisikGood(0);
    setFisikBad(0);
    setSalesQty(0);
    setSlocActual(asg.sloc || '');
    setSlocMatchStatus('Match');
    setUnmatchReason('');
    setBatchCode('');
    setExpiredDate('');
    setWmsContext('GENERAL');
    setMsltcStatus('SKU Aman');
    setBadStockReason('');
    setRemarks('');
    setEvidenceUrl('');
    setNotice(null);
    loadHistoryForAssignment(asg.assignmentId);
  };

  const applyScannedBarcode = (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    const match = roleScopedAssignments.find(
      (a) =>
        a.sku.toLowerCase() === clean.toLowerCase() ||
        a.assignmentId.toLowerCase() === clean.toLowerCase() ||
        a.sloc.toLowerCase() === clean.toLowerCase()
    );
    setIsScannerOpen(false);
    setManualScanCode('');
    if (match) {
      if (match.status === 'COMPLETED') setViewMode('COMPLETED');
      else setViewMode('ACTIVE');
      selectAssignment(match);
      setNotice({
        type: 'success',
        text: `Barcode/SKU "${clean}" ditemukan -> ${match.sku} (${match.productName})`,
      });
    } else {
      setSearch(clean);
      setNotice({
        type: 'warning',
        text: `Kode "${clean}" dimasukkan ke pencarian. Tidak ada tugas exact match untuk role ini.`,
      });
    }
  };

  useEffect(() => {
    if (!isScannerOpen) return;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startScanner = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setScannerStatus('Kamera tidak tersedia di perangkat/browser ini. Gunakan input SKU/Barcode manual di bawah.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (scanVideoRef.current) {
          scanVideoRef.current.srcObject = stream;
          await scanVideoRef.current.play().catch(() => {});
        }
        const BarcodeDetectorCtor = (window as any).BarcodeDetector;
        if (!BarcodeDetectorCtor) {
          setScannerStatus('Kamera aktif. Browser belum mendukung auto-detect BarcodeDetector; ketik SKU/Barcode di bawah.');
          return;
        }
        const detector = new BarcodeDetectorCtor({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'],
        });
        setScannerStatus('Arahkan kamera ke barcode / QR rak atau produk...');
        const tick = async () => {
          if (cancelled || !scanVideoRef.current) return;
          try {
            if (scanVideoRef.current.readyState >= 2) {
              const detected = await detector.detect(scanVideoRef.current);
              if (detected && detected.length > 0 && detected[0]?.rawValue) {
                applyScannedBarcode(String(detected[0].rawValue));
                return;
              }
            }
          } catch {
            // continue scanning
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setScannerStatus('Izin kamera ditolak atau kamera sibuk. Ketik SKU/Barcode secara manual di bawah.');
      }
    };

    startScanner();
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [isScannerOpen]);

  // Smart WMS / SuperSheet shelf-life evaluation (Inbound WMS vs Sales/Display vs General)
  const wmsEval = useMemo(
    () =>
      evaluateWmsShelfLife({
        expiredDate,
        productType: selectedAsg?.productType,
        wmsContext,
        fisikBad,
      }),
    [expiredDate, selectedAsg?.productType, wmsContext, fisikBad]
  );
  const remainingDays = wmsEval.remainingDays;

  useEffect(() => {
    setMsltcStatus(wmsEval.msltcStatus);
  }, [wmsEval.msltcStatus]);

  const liveFormula = useMemo(() => {
    return computeCountingFormula({
      fisikGood,
      fisikBad,
      salesQty,
      availableSystem: selectedAsg?.availableSystem ?? 0,
      slocMatchStatus,
    });
  }, [fisikGood, fisikBad, salesQty, selectedAsg?.availableSystem, slocMatchStatus]);

  const roleScopedAssignments = useMemo(() => {
    return assignments.filter((a) => {
      if (a.status === 'CANCELLED') return false;
      return true;
    });
  }, [assignments]);

  const belumCount = useMemo(
    () => roleScopedAssignments.filter((a) => a.status !== 'COMPLETED').length,
    [roleScopedAssignments]
  );
  const sudahCount = useMemo(
    () => roleScopedAssignments.filter((a) => a.status === 'COMPLETED').length,
    [roleScopedAssignments]
  );

  const filteredAssignments = useMemo(() => {
    return roleScopedAssignments.filter((a) => {
      if (viewMode === 'ACTIVE' && a.status === 'COMPLETED') return false;
      if (viewMode === 'COMPLETED' && a.status !== 'COMPLETED') return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          a.sku.toLowerCase().includes(q) ||
          a.productName.toLowerCase().includes(q) ||
          a.sloc.toLowerCase().includes(q) ||
          a.assignmentId.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [roleScopedAssignments, viewMode, search]);

  const filteredValidationResults = useMemo(() => {
    return allMyResults.filter((tx) => {

      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          tx.sku.toLowerCase().includes(q) ||
          (tx.productName || '').toLowerCase().includes(q) ||
          tx.slocActual.toLowerCase().includes(q) ||
          tx.countingId.toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (validationFilter === 'GAP') return tx.variance !== 0 || tx.result === 'UNMATCH';
      if (validationFilter === 'MATCH') return tx.variance === 0 && tx.result === 'MATCH';
      if (validationFilter === 'TA_PENDING') return !tx.latestAudit || tx.latestAudit.validationStatus === 'PENDING';
      if (validationFilter === 'TA_APPROVED') return tx.latestAudit?.validationStatus === 'APPROVED';
      if (validationFilter === 'TA_RECOUNT') {
        return (
          tx.latestAudit?.validationStatus === 'RECOUNT_REQUIRED' ||
          tx.latestAudit?.validationStatus === 'REJECTED'
        );
      }
      return true;
    });
  }, [allMyResults, userRole, search, validationFilter]);

  const requiresPhotoAndReason =
    liveFormula.variance !== 0 ||
    slocMatchStatus === 'Unmatch' ||
    msltcStatus === 'SKU Bad' ||
    fisikBad > 0;

  const hasAnyExplanation = Boolean(
    remarks.trim() || unmatchReason.trim() || badStockReason.trim()
  );

  const handleSaveOrSubmit = async (isDraft: boolean) => {
    if (!selectedAsg) return;

    if (slocMatchStatus === 'Unmatch' && !unmatchReason.trim()) {
      triggerInputError('SLOC Unmatch: Wajib pilih atau isi alasan kenapa SLOC rak fisik tidak sesuai sistem.');
      return;
    }

    if ((msltcStatus === 'SKU Bad' || fisikBad > 0) && !badStockReason.trim()) {
      triggerInputError('MSLTC / Bad Stock: Wajib isi keterangan kenapa SKU Bad / Near ED / Rusak.');
      return;
    }

    if (!isDraft && requiresPhotoAndReason) {
      if (!evidenceUrl) {
        triggerInputError(`${liveFormula.headline} — WAJIB lampirkan Foto Bukti (Evidence) sebelum Submit!`);
        return;
      }
      if (!hasAnyExplanation) {
        triggerInputError(
          `${liveFormula.headline} — WAJIB tulis alasan kenapa terjadi Gap (+/-), Unmatch SLOC, atau Bad Stock sebelum Submit.`,
          'warning'
        );
        return;
      }
      if (liveFormula.variance !== 0 && !remarks.trim()) {
        triggerInputError(
          `Ditemukan ${liveFormula.variance > 0 ? `Gap Plus (+${liveFormula.variance})` : `Gap Minus (${liveFormula.variance})`}. Mohon isi catatan alasan selisih pada kolom Remarks.`,
          'warning'
        );
        return;
      }
    }

    setSaving(true);
    setNotice(null);
    try {
      const idempotencyKey = `CNT_${selectedAsg.assignmentId}_${Date.now()}_${isDraft ? 'DRAFT' : 'SUBMIT'}`;
      const res = await apiFetch<{
        transaction: CountingTransactionRecord;
        formula: ReturnType<typeof computeCountingFormula>;
        fraudFlags?: Array<{ label: string }>;
      }>('/api/dcc/counting', {
        method: 'POST',
        body: JSON.stringify({
          assignmentId: selectedAsg.assignmentId,
          fisikGood,
          fisikBad,
          salesQty,
          slocActual: slocActual.trim() || selectedAsg.sloc,
          slocMatchStatus,
          unmatchReason: unmatchReason.trim(),
          batchCode: batchCode.trim(),
          expiredDate,
          wmsContext,
          wmsMinDays: wmsEval.requiredMinDays,
          msltcStatus,
          badStockReason: badStockReason.trim(),
          remarks: remarks.trim(),
          evidenceUrl,
          isDraft,
          idempotencyKey,
          openedAtIso,
          geoLocation: geoLocation || undefined,
        }),
      });

      const flags = parseFraudFlags(res.transaction?.fraudFlagsJson);
      triggerSuccessHaptic();
      if (isDraft) {
        setNotice({
          type: 'success',
          text: `Save Input berhasil (${res.transaction.countingId} • Batch v${res.transaction.versionNo}). Batch sebelumnya tetap tersimpan aman.`,
        });
      } else if (flags.length > 0) {
        setNotice({
          type: 'warning',
          text: `Submit tersimpan (${res.transaction.countingId}): ${res.formula.headline}. Peringatan Audit Sistem: ${flags.map((f) => f.label).join(', ')}.`,
        });
      } else {
        setNotice({
          type: res.formula.result === 'MATCH' ? 'success' : 'warning',
          text: `Submit Counting selesai (${res.transaction.countingId}): ${res.formula.headline}. Hasil dicatat ke tab Hasil & Validasi TA.`,
        });
      }

      await Promise.all([
        loadAssignments(),
        loadHistoryForAssignment(selectedAsg.assignmentId),
        loadMyCountingResults(),
      ]);
    } catch (err: any) {
      triggerInputError(err.message || 'Gagal menyimpan data counting.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportResultsCsv = () => {
    if (filteredValidationResults.length === 0) return;
    const headers = [
      'CountingID',
      'AssignmentID',
      'SKU',
      'Nama Produk',
      'Tipe',
      'SLOC Sistem',
      'SLOC Aktual',
      'Status SLOC',
      'Available',
      'Total Fisik',
      'Gap (+/-)',
      'Hasil',
      'Alasan Gap / Unmatch',
      'Status MSLTC',
      'Validasi TA',
      'Catatan TA',
      'Waktu',
    ];
    const rows = filteredValidationResults.map((t) => [
      t.countingId,
      t.assignmentId,
      t.sku,
      t.productName || '-',
      t.productType || '-',
      t.slocSystem,
      t.slocActual,
      t.slocMatchStatus,
      t.availableSystem,
      t.totalFisik,
      t.variance > 0 ? `+${t.variance}` : t.variance,
      t.result,
      [t.remarks, t.unmatchReason, t.badStockReason].filter(Boolean).join(' | ') || '-',
      t.msltcStatus || 'SKU Aman',
      t.latestAudit?.validationStatus || 'PENDING',
      t.latestAudit?.auditNotes || '-',
      t.createdAt ? formatWibTimestamp(t.submittedAt || t.createdAt) : '-',
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Hasil_Counting_${userRole.toUpperCase()}_${hubCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderStepper = (
    label: string,
    sublabel: string,
    value: number,
    onChange: (next: number) => void,
    accentClass: string
  ) => (
    <div className="bg-sky-50/70 border border-sky-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
      <div>
        <div className="text-sm font-bold text-slate-900">{label}</div>
        <div className="text-xs text-slate-500">{sublabel}</div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(0, value - 1))}
          className="w-11 h-11 rounded-xl bg-white border border-sky-300 text-slate-800 hover:bg-sky-100 active:scale-95 flex items-center justify-center shadow-xs cursor-pointer"
          aria-label={`Kurangi ${label}`}
        >
          <Minus className="w-5 h-5" />
        </button>
        <input
          type="number"
          min={0}
          value={value}
          onChange={(e) => onChange(Math.max(0, parseInt(e.target.value || '0', 10) || 0))}
          className={`w-16 h-11 text-center font-mono tabular-nums font-bold text-lg bg-white border border-sky-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 ${accentClass}`}
        />
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          className="w-11 h-11 rounded-xl bg-sky-600 hover:bg-sky-500 text-white active:scale-95 flex items-center justify-center shadow-xs cursor-pointer"
          aria-label={`Tambah ${label}`}
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="bg-sky-50 min-h-[calc(100vh-140px)] rounded-3xl border border-sky-200 p-4 sm:p-6 text-slate-900 space-y-5">
      {/* Astro Crew Mode Switcher Bar (Mode DCC <-> Inbound / Putaway / Replenish) */}
      {onSwitchWmsMode && (
        <div className="bg-slate-900 rounded-2xl p-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="px-2.5 py-1 text-[11px] font-bold text-slate-400">ASTRO CREW MODE:</span>
          <button
            type="button"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-600 text-white font-bold flex items-center gap-1.5 cursor-default"
          >
            <PackageCheck className="w-4 h-4" />
            <span>Mode DCC Counting</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchWmsMode('INBOUND')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Truck className="w-4 h-4 text-emerald-400" />
            <span>Mode Inbound</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchWmsMode('PUTAWAY')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-4 h-4 text-sky-400" />
            <span>Mode Putaway Task</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchWmsMode('REPLENISH')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <PackagePlus className="w-4 h-4 text-purple-400" />
            <span>Mode Replenish</span>
          </button>
        </div>
      )}

      {/* Top Operational Bar */}
      <div className="bg-white rounded-2xl border border-sky-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="px-2.5 py-0.5 rounded-lg bg-sky-100 text-sky-800 font-bold">
              HUB {hubCode}
            </span>
            <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 font-bold">
              {userRole === 'ic'
                ? 'IC Mode · Khusus DRY'
                : userRole === 'qa'
                ? 'QA Mode · Fresh / Frozen / Chiller'
                : 'DCC Mobile Counting'}
            </span>
            <span className="text-slate-500">Petugas: {userName}</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-1">
            Gas Counting Lapangan, Gap (+/-) &amp; Hasil Validasi TA
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedAsg && viewMode !== 'VALIDATION' && (
            <button
              type="button"
              onClick={() => setSelectedAsg(null)}
              className="lg:hidden min-h-[44px] px-3.5 py-2.5 bg-sky-100 hover:bg-sky-200 text-sky-900 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Daftar Tugas</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsReqScheduleOpen(true)}
            className="min-h-[44px] px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>Req Schedule ke Leader</span>
            {myScheduleRequests.filter((r) => r.status === 'PENDING').length > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-mono tabular-nums">
                {myScheduleRequests.filter((r) => r.status === 'PENDING').length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={refreshAll}
            className="min-h-[44px] px-4 py-2.5 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading || resultsLoading ? 'animate-spin' : ''}`} />
            <span>Segerin Data</span>
          </button>
        </div>
      </div>

      {/* Primary Role-Separated Segmented Switcher: Belum Dihitung | Sudah Dihitung | Hasil & Validasi TA */}
      <div className="bg-white rounded-2xl border border-sky-200 p-2 grid grid-cols-1 sm:grid-cols-3 gap-2 shadow-xs">
        <button
          type="button"
          onClick={() => setViewMode('ACTIVE')}
          className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
            viewMode === 'ACTIVE'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-sky-50/70 text-slate-700 hover:bg-sky-100'
          }`}
        >
          <span className="flex items-center gap-2">
            <Clock className="w-4 h-4" />
            <span>Belum Dihitung</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-mono tabular-nums ${
              viewMode === 'ACTIVE' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {belumCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('COMPLETED')}
          className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
            viewMode === 'COMPLETED'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'bg-sky-50/70 text-slate-700 hover:bg-sky-100'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>Sudah Dihitung</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-mono tabular-nums ${
              viewMode === 'COMPLETED' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {sudahCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewMode('VALIDATION');
            loadMyCountingResults();
          }}
          className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
            viewMode === 'VALIDATION'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-sky-50/70 text-slate-700 hover:bg-sky-100'
          }`}
        >
          <span className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4" />
            <span>Hasil &amp; Validasi TA</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-mono tabular-nums ${
              viewMode === 'VALIDATION' ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-800'
            }`}
          >
            {allMyResults.length}
          </span>
        </button>
      </div>

      {notice && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-medium flex items-start gap-2.5 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : notice.type === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {viewMode === 'VALIDATION' ? (
        /* DEDICATED VALIDATION & COUNTING RESULTS LOG VIEW */
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-sky-200 p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari SKU, Nama Produk, SLOC, ID Counting..."
                className="w-full pl-9 pr-3 py-2.5 bg-sky-50/70 border border-sky-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'GAP', label: 'Ada Gap / Unmatch' },
                  { id: 'MATCH', label: 'Match' },
                  { id: 'TA_PENDING', label: 'Menunggu TA' },
                  { id: 'TA_APPROVED', label: 'Validasi Approved' },
                  { id: 'TA_RECOUNT', label: 'Perlu Recount' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setValidationFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold border cursor-pointer ${
                    validationFilter === f.id
                      ? 'bg-indigo-600 text-white border-indigo-700'
                      : 'bg-sky-50 text-slate-700 border-sky-200 hover:bg-sky-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}

              <button
                type="button"
                onClick={handleExportResultsCsv}
                disabled={filteredValidationResults.length === 0}
                className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCountingToExcel(
                    filteredValidationResults,
                    hubCode,
                    `Hasil_Counting_${userRole.toUpperCase()}`
                  )
                }
                disabled={filteredValidationResults.length === 0}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Download Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-sky-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-sky-100/80 text-slate-700 font-bold uppercase text-[11px] border-b border-sky-200">
                  <tr>
                    <th className="px-4 py-3">SKU &amp; Produk</th>
                    <th className="px-3 py-3">SLOC Aktual</th>
                    <th className="px-3 py-3 text-right">Avail</th>
                    <th className="px-3 py-3 text-right">Total Fisik</th>
                    <th className="px-3 py-3 text-center">Gap (+/-)</th>
                    <th className="px-3 py-3">Alasan &amp; MSLTC</th>
                    <th className="px-3 py-3 text-center">Bukti Foto</th>
                    <th className="px-3 py-3">Status Validasi TA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-100">
                  {resultsLoading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                        Memuat hasil counting &amp; validasi TA...
                      </td>
                    </tr>
                  ) : filteredValidationResults.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                        Belum ada hasil counting tercatat untuk filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredValidationResults.map((tx) => {
                      const gapLabel =
                        tx.variance > 0
                          ? `+${tx.variance} (LBH)`
                          : tx.variance < 0
                          ? `${tx.variance} (LDP)`
                          : '0 (MATCH)';
                      const taVal = tx.latestAudit?.validationStatus || 'PENDING';
                      const combinedReason = [tx.remarks, tx.unmatchReason, tx.badStockReason]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <tr key={tx.countingId} className="hover:bg-sky-50/50">
                          <td className="px-4 py-3">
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
                                <div className="font-mono font-bold text-slate-900">
                                  {tx.sku}{' '}
                                  {tx.productType && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 ml-1">
                                      {tx.productType}
                                    </span>
                                  )}
                                </div>
                                <div className="text-slate-700 font-medium line-clamp-1 max-w-xs">
                                  {tx.productName || tx.countingId}
                                </div>
                                <div className="flex items-center gap-1.5 mt-1">
                                  {tx.countedByAvatar ? (
                                    <img
                                      src={tx.countedByAvatar}
                                      alt={tx.countedByName || 'Counter'}
                                      referrerPolicy="no-referrer"
                                      className="w-4 h-4 rounded-full object-cover border border-slate-300"
                                    />
                                  ) : (
                                    <span className="w-4 h-4 rounded-full bg-slate-800 text-white text-[8px] font-bold flex items-center justify-center">
                                      {(tx.countedByName || 'MP').slice(0, 2).toUpperCase()}
                                    </span>
                                  )}
                                  <span className="text-[10px] font-semibold text-slate-700 truncate max-w-[110px]">
                                    {tx.countedByName || '-'}
                                  </span>
                                  {tx.countedByRole && (
                                    <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-slate-100 text-slate-600 uppercase">
                                      {OFFICIAL_ROLES[normalizeRole(tx.countedByRole)]?.shortLabel || tx.countedByRole}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
                                  {formatWibTimestamp(tx.submittedAt || tx.createdAt)}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-3 font-mono">
                            <div className="font-bold text-slate-800">{tx.slocActual}</div>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                tx.slocMatchStatus === 'Match'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              SLOC {tx.slocMatchStatus}
                            </span>
                          </td>

                          <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold">
                            {tx.availableSystem}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                            {tx.totalFisik}
                          </td>

                          <td className="px-3 py-3 text-center font-mono tabular-nums">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-lg font-extrabold text-[11px] ${
                                tx.variance === 0 && tx.result === 'MATCH'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : tx.variance > 0
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {gapLabel}
                            </span>
                            {parseFraudFlags(tx.fraudFlagsJson).length > 0 && (
                              <div className="mt-1 flex flex-wrap justify-center gap-1 font-sans">
                                {parseFraudFlags(tx.fraudFlagsJson).map((f) => (
                                  <span key={f.code} className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                    {f.label}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3 max-w-xs">
                            <div className="text-slate-700 leading-snug">
                              {combinedReason || <span className="text-slate-400">-</span>}
                            </div>
                            {tx.msltcStatus === 'SKU Bad' && (
                              <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                                MSLTC: SKU Bad {tx.expiredDate ? `(ED ${tx.expiredDate})` : ''}
                              </span>
                            )}
                          </td>

                          <td className="px-3 py-3 text-center">
                            {tx.evidenceUrl ? (
                              <button
                                type="button"
                                onClick={() => setPreviewEvidenceTx(tx)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 text-sky-900 font-bold text-[11px] cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Lihat Foto</span>
                              </button>
                            ) : (
                              <span className="text-slate-400 text-[11px]">-</span>
                            )}
                          </td>

                          <td className="px-3 py-3">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-lg font-bold text-[11px] ${
                                taVal === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : taVal === 'RECOUNT_REQUIRED'
                                  ? 'bg-amber-100 text-amber-900'
                                  : taVal === 'REJECTED'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {taVal}
                            </span>
                            {tx.latestAudit?.auditNotes && (
                              <p className="text-[11px] text-slate-600 mt-1 max-w-xs">
                                {tx.latestAudit.auditNotes}
                              </p>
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
      ) : (
        /* MAIN SPLIT GRID: QUEUE (LEFT) + COUNTING CARD (RIGHT) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Assignment List Column */}
          <div className={`lg:col-span-5 space-y-3 ${selectedAsg ? 'hidden lg:block' : 'block'}`}>
            <div className="bg-white rounded-2xl border border-sky-200 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari SKU, Nama Produk, SLOC, AssignmentID..."
                    className="w-full min-h-[44px] pl-9 pr-3 py-2.5 bg-sky-50/70 border border-sky-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setScannerStatus('Mengaktifkan kamera scanner...');
                    setIsScannerOpen(true);
                  }}
                  className="min-h-[44px] px-3 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  title="Scan Barcode / QR"
                >
                  <ScanBarcode className="w-4 h-4 text-sky-400" />
                  <span className="hidden sm:inline">Scan</span>
                </button>
              </div>
              <div className="text-[11px] text-slate-500 flex items-center justify-between">
                <span>
                  Menampilkan <strong>{filteredAssignments.length}</strong> tugas{' '}
                  {viewMode === 'ACTIVE' ? 'Belum Dihitung' : 'Sudah Dihitung'}
                </span>
                <span className="font-mono">{userRole === 'ic' ? 'DRY ONLY' : userRole === 'qa' ? 'PERISHABLE' : 'ALL TYPES'}</span>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[68vh] overflow-y-auto pr-1">
              {loading ? (
                <div className="bg-white rounded-2xl border border-sky-200 p-8 text-center text-xs text-slate-500">
                  Memuat daftar assignment {hubCode}...
                </div>
              ) : filteredAssignments.length === 0 ? (
                <div className="bg-white rounded-2xl border border-sky-200 p-8 text-center space-y-2">
                  <PackageCheck className="w-10 h-10 text-sky-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-800">
                    {viewMode === 'ACTIVE'
                      ? 'Semua tugas sudah dihitung atau belum ada penarikan baru'
                      : 'Belum ada tugas yang selesai dihitung'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Minta Leader HUB menarik SKU melalui menu Leader Pull agar tugas masuk ke halaman ini.
                  </p>
                </div>
              ) : (
                filteredAssignments.map((asg) => {
                  const isSelected = selectedAsg?.assignmentId === asg.assignmentId;
                  return (
                    <button
                      key={asg.assignmentId}
                      type="button"
                      onClick={() => selectAssignment(asg)}
                      className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-sky-600 text-white border-sky-700 shadow-md'
                          : 'bg-white hover:bg-sky-100/60 border-sky-200 text-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <ProductImage
                            sku={asg.sku}
                            productName={asg.productName}
                            productType={asg.productType}
                            imageUrl={asg.imageUrl}
                            barcode={asg.barcode}
                            autoResolve
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className={`text-xs font-mono font-bold ${isSelected ? 'text-sky-100' : 'text-sky-700'}`}>
                              {asg.assignmentId} · {asg.productType} {asg.isRecount ? '· RECOUNT' : ''}
                            </div>
                            <h3 className="font-bold text-sm mt-0.5 line-clamp-2">{asg.productName}</h3>
                            <div className={`text-xs mt-1 font-mono ${isSelected ? 'text-sky-100' : 'text-slate-600'}`}>
                              SKU: {asg.sku} · SLOC: {asg.sloc}
                            </div>
                            <div className={`flex items-center gap-1.5 mt-1 text-[11px] ${isSelected ? 'text-sky-100' : 'text-slate-500'}`}>
                              {asg.picAvatar ? (
                                <img
                                  src={asg.picAvatar}
                                  alt={asg.picName}
                                  referrerPolicy="no-referrer"
                                  className="w-4 h-4 rounded-full object-cover border border-white/40"
                                />
                              ) : (
                                <span className={`w-4 h-4 rounded-full text-[8px] font-bold flex items-center justify-center ${isSelected ? 'bg-white/25 text-white' : 'bg-slate-200 text-slate-700'}`}>
                                  {(asg.picName || 'MP').slice(0, 2).toUpperCase()}
                                </span>
                              )}
                              <span className="truncate">{asg.picName} ({asg.mpRole.toUpperCase()})</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : asg.status === 'COMPLETED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : asg.status === 'RECOUNT_REQUESTED'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {asg.status === 'COMPLETED' ? 'SUDAH' : asg.isRecount ? 'RECOUNT' : 'BELUM'}
                          </div>
                          <div className={`text-xs font-mono tabular-nums mt-1.5 ${isSelected ? 'text-sky-100' : 'text-slate-500'}`}>
                            Avail: {asg.availableSystem}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Counting Workspace Column */}
          <div className={`lg:col-span-7 ${selectedAsg ? 'block' : 'hidden lg:block'}`}>
            {!selectedAsg ? (
              <div className="bg-white rounded-3xl border border-sky-200 p-10 text-center space-y-3">
                <PackageCheck className="w-12 h-12 text-sky-400 mx-auto" />
                <h3 className="text-lg font-bold text-slate-900">Pilih Tugas Counting</h3>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                  Klik salah satu SKU assignment di sebelah kiri untuk menghitung Fisik Good, Fisik Bad, Sales, cek SLOC &amp; MSLTC, foto evidence, dan simpan atau submit hasil opname.
                </p>
              </div>
            ) : (
              <div className={`space-y-4 pb-24 sm:pb-6 ${shakeForm ? 'animate-input-shake' : ''}`}>
                {/* SKU Header Card */}
                <div className="bg-white rounded-3xl border border-sky-200 p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <ProductImage
                        sku={selectedAsg.sku}
                        productName={selectedAsg.productName}
                        productType={selectedAsg.productType}
                        imageUrl={selectedAsg.imageUrl}
                        barcode={selectedAsg.barcode}
                        autoResolve
                        allowRefresh
                        size="lg"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-sky-700 font-semibold">
                          <span className="font-mono">{selectedAsg.assignmentId}</span>
                          <span aria-hidden="true">·</span>
                          <span>{selectedAsg.productType}</span>
                          <span aria-hidden="true">·</span>
                          <span>{selectedAsg.frequency} ({selectedAsg.dccDate})</span>
                        </div>
                        <h3 className="text-lg sm:text-xl font-bold text-slate-900 mt-1">
                          {selectedAsg.productName}
                        </h3>
                        <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-2 font-mono">
                          <span>SKU: <strong className="text-slate-900">{selectedAsg.sku}</strong></span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1.5 font-sans">
                            {selectedAsg.picAvatar ? (
                              <img
                                src={selectedAsg.picAvatar}
                                alt={selectedAsg.picName}
                                referrerPolicy="no-referrer"
                                className="w-5 h-5 rounded-full object-cover border border-sky-300"
                              />
                            ) : (
                              <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[9px] font-bold flex items-center justify-center">
                                {(selectedAsg.picName || 'MP').slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <span>PIC: <strong>{selectedAsg.picName}</strong></span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {selectedAsg.isRecount && (
                      <div className="px-3 py-1.5 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold">
                        RECOUNT TASK
                      </div>
                    )}
                  </div>

                  {selectedAsg.leaderNotes && (
                    <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
                      <strong>Catatan Leader:</strong> {selectedAsg.leaderNotes}
                    </div>
                  )}

                  {/* System Metrics Strip */}
                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-sky-100">
                    <div className="bg-sky-50/70 rounded-2xl p-3">
                      <div className="text-xs text-slate-500">SLOC Sistem</div>
                      <div className="font-mono font-bold text-sm text-sky-800 mt-0.5">{selectedAsg.sloc}</div>
                    </div>
                    <div className="bg-sky-50/70 rounded-2xl p-3">
                      <div className="text-xs text-slate-500">System Stock</div>
                      <div className="font-mono tabular-nums font-bold text-lg text-slate-900">
                        {selectedAsg.systemStock}
                      </div>
                    </div>
                    <div className="bg-sky-100/70 rounded-2xl p-3">
                      <div className="text-xs text-sky-800 font-semibold">Available System</div>
                      <div className="font-mono tabular-nums font-bold text-lg text-sky-900">
                        {selectedAsg.availableSystem}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quantity Steppers Card */}
                <div className="bg-white rounded-3xl border border-sky-200 p-5 shadow-xs space-y-3">
                  <h4 className="font-bold text-sm text-slate-900">Input Kuantitas Lapangan</h4>

                  {renderStepper('Fisik Good', 'Barang layak jual sesuai rak', fisikGood, setFisikGood, 'text-emerald-700')}
                  {renderStepper('Fisik Bad', 'Barang rusak / expired / karantina', fisikBad, setFisikBad, 'text-rose-700')}
                  {renderStepper('Sales', 'Qty terjual / sedang picking saat counting', salesQty, setSalesQty, 'text-sky-700')}

                  {/* Live Formula Verification Banner (Gap Plus / Gap Minus / Match) */}
                  <div
                    className={`p-4 rounded-2xl border mt-2 ${
                      liveFormula.result === 'MATCH'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                        : liveFormula.gapType === 'PLUS'
                        ? 'bg-blue-50 border-blue-300 text-blue-950'
                        : 'bg-rose-50 border-rose-300 text-rose-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold opacity-85">
                          Total Fisik ({liveFormula.totalFisik}) − Available System ({liveFormula.availableSystem}) = Gap{' '}
                          <span className="font-mono tabular-nums font-bold">
                            {liveFormula.variance > 0 ? `+${liveFormula.variance}` : liveFormula.variance}
                          </span>
                        </div>
                        <div className="text-base font-extrabold mt-0.5">{liveFormula.headline}</div>
                        <div className="text-xs font-semibold mt-0.5">{liveFormula.subMessage}</div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs opacity-75">Total Fisik</div>
                        <div className="text-2xl font-black">{liveFormula.totalFisik}</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* SLOC, MSLTC, Batch, Alasan & Photo Evidence Card */}
                <div className="bg-white rounded-3xl border border-sky-200 p-5 shadow-xs space-y-4 text-xs">
                  <h4 className="font-bold text-sm text-slate-900">
                    Verifikasi SLOC, MSLTC, Alasan Gap &amp; Bukti Foto
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">SLOC Aktual di Rak</label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 text-sky-600 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={slocActual}
                          onChange={(e) => setSlocActual(e.target.value.toUpperCase())}
                          placeholder={selectedAsg.sloc}
                          className="w-full pl-9 pr-3 py-2.5 bg-sky-50/70 border border-sky-200 rounded-xl font-mono font-bold text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Status Kesesuaian SLOC</label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['Match', 'Unmatch'] as SlocMatchStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setSlocMatchStatus(st)}
                            className={`py-2.5 rounded-xl font-bold border transition-colors cursor-pointer ${
                              slocMatchStatus === st
                                ? st === 'Match'
                                  ? 'bg-emerald-600 text-white border-emerald-700'
                                  : 'bg-rose-600 text-white border-rose-700'
                                : 'bg-sky-50 text-slate-700 border-sky-200'
                            }`}
                          >
                            SLOC {st}
                          </button>
                        ))}
                      </div>
                    </div>

                    {slocMatchStatus === 'Unmatch' && (
                      <div className="sm:col-span-2 bg-rose-50/70 border border-rose-200 rounded-2xl p-3 space-y-2">
                        <label className="block font-bold text-rose-800">
                          Kenapa SLOC Unmatch? (Wajib diisi) *
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {UNMATCH_SLOC_REASONS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setUnmatchReason(preset)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                unmatchReason === preset
                                  ? 'bg-rose-600 text-white border-rose-700'
                                  : 'bg-white text-rose-800 border-rose-200 hover:bg-rose-100'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={unmatchReason}
                          onChange={(e) => setUnmatchReason(e.target.value)}
                          placeholder="Tulis alasan detail kenapa rak tidak cocok..."
                          className="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl text-slate-900"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Batch Code (Opsional)</label>
                      <input
                        type="text"
                        value={batchCode}
                        onChange={(e) => setBatchCode(e.target.value)}
                        placeholder="Contoh: B-2026-A"
                        className="w-full px-3 py-2.5 bg-sky-50/70 border border-sky-200 rounded-xl font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1 flex items-center justify-between">
                        <span>Expired Date (Cek WMS &amp; SuperSheet)</span>
                        {remainingDays !== null && (
                          <span
                            className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                              wmsEval.isSafe ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-600 text-white'
                            }`}
                          >
                            {remainingDays <= 0 ? `EXPIRED (${remainingDays}h)` : `Sisa ${remainingDays} hari`}
                          </span>
                        )}
                      </label>
                      <input
                        type="date"
                        value={expiredDate}
                        onChange={(e) => setExpiredDate(e.target.value)}
                        className="w-full px-3 py-2.5 bg-sky-50/70 border border-sky-200 rounded-xl"
                      />
                    </div>

                    <div className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">Konteks Jalur Stok WMS / SuperSheet:</span>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { id: 'GENERAL', label: 'Opname Umum (30h)' },
                              { id: 'INBOUND_WMS', label: 'Inbound WMS' },
                              { id: 'SALES_DISPLAY', label: 'Sales / Display (14h)' },
                            ] as const
                          ).map((ctxOpt) => (
                            <button
                              key={ctxOpt.id}
                              type="button"
                              onClick={() => setWmsContext(ctxOpt.id)}
                              className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                                wmsContext === ctxOpt.id
                                  ? 'bg-sky-600 text-white border-sky-700'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50'
                              }`}
                            >
                              {ctxOpt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div
                        className={`p-2.5 rounded-xl border text-[11px] ${
                          wmsEval.isSafe
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-rose-50 border-rose-200 text-rose-900'
                        }`}
                      >
                        <div className="font-bold">
                          {wmsEval.decisionLabel} (Min: {wmsEval.requiredMinDays} hari)
                        </div>
                        <div className="mt-0.5">{wmsEval.guidance}</div>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Status MSLTC</label>
                      <select
                        value={msltcStatus}
                        onChange={(e) => setMsltcStatus(e.target.value as MsltcStatus)}
                        className={`w-full px-3 py-2.5 border rounded-xl font-bold ${
                          msltcStatus === 'SKU Bad'
                            ? 'bg-rose-50 border-rose-300 text-rose-800'
                            : 'bg-sky-50/70 border-sky-200 text-slate-900'
                        }`}
                      >
                        <option value="SKU Aman">SKU Aman (Lolos WMS / Sales)</option>
                        <option value="SKU Bad">SKU Bad (Near ED / Hold / Rusak)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Alasan Bad Stock / MSLTC {(msltcStatus === 'SKU Bad' || fisikBad > 0) && <span className="text-rose-600">*</span>}
                      </label>
                      <input
                        type="text"
                        value={badStockReason}
                        onChange={(e) => setBadStockReason(e.target.value)}
                        placeholder="Kemasan penyok / Near ED / Expired..."
                        className="w-full px-3 py-2.5 bg-sky-50/70 border border-sky-200 rounded-xl"
                      />
                    </div>

                    {(msltcStatus === 'SKU Bad' || fisikBad > 0) && (
                      <div className="sm:col-span-2 flex flex-wrap gap-1.5">
                        {BAD_STOCK_REASONS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setBadStockReason(preset)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              badStockReason === preset
                                ? 'bg-amber-600 text-white border-amber-700'
                                : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Remarks & Quick Gap Explanation Chips */}
                  <div className="space-y-2">
                    <label className="block font-bold text-slate-700">
                      Penjelasan Alasan Selisih / Kenapa Terjadi Gap (+/-) atau Unmatch{' '}
                      {requiresPhotoAndReason && <span className="text-rose-600">* WAJIB</span>}
                    </label>
                    {liveFormula.variance !== 0 && (
                      <div className="space-y-1.5">
                        <div className={`text-[11px] font-bold ${liveFormula.variance < 0 ? 'text-rose-700' : 'text-blue-700'}`}>
                          {liveFormula.variance < 0
                            ? `Alasan Gap Minus (${liveFormula.variance} pcs · LDP):`
                            : `Alasan Gap Plus (+${liveFormula.variance} pcs · LBH):`}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(liveFormula.variance < 0 ? GAP_MINUS_REASONS : GAP_PLUS_REASONS).map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => setRemarks(chip)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                remarks === chip
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-sky-50 text-slate-700 border-sky-200 hover:bg-sky-100'
                              }`}
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <textarea
                      rows={2}
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Jelaskan penyebab gap plus/minus atau temuan di rak secara detail (kenapa selisih / unmatch)..."
                      className={`w-full px-3 py-2 rounded-xl border ${
                        requiresPhotoAndReason && !remarks.trim()
                          ? 'bg-rose-50/40 border-rose-300'
                          : 'bg-sky-50/70 border-sky-200'
                      }`}
                    />
                  </div>

                  {/* Mandatory Validation Checklist if Gap / Unmatch / Bad Stock */}
                  {requiresPhotoAndReason && (
                    <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1">
                      <div className="font-bold flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-amber-700" />
                        <span>Syarat Wajib Submit Unmatch / Gap (+/-) / Bad Stock:</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                        <div className={evidenceUrl ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                          {evidenceUrl ? '✓ Foto Evidence Terlampir' : '✕ Wajib Lampirkan Foto Bukti'}
                        </div>
                        <div className={hasAnyExplanation ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                          {hasAnyExplanation ? '✓ Alasan / Penjelasan Terisi' : '✕ Wajib Isi Alasan Kenapa Unmatch/Gap'}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Camera / Photo Evidence Trigger */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-sky-100">
                    <div className="flex items-center gap-3">
                      {evidenceUrl ? (
                        <img
                          src={evidenceUrl}
                          alt="Evidence SKU"
                          className="w-14 h-14 rounded-xl object-cover border border-sky-300"
                        />
                      ) : (
                        <div
                          className={`w-14 h-14 rounded-xl border border-dashed flex items-center justify-center ${
                            requiresPhotoAndReason
                              ? 'bg-rose-50 border-rose-400 text-rose-500'
                              : 'bg-sky-50 border-sky-300 text-sky-500'
                          }`}
                        >
                          <Camera className="w-5 h-5" />
                        </div>
                      )}
                      <div>
                        <div className="font-bold text-slate-900">
                          {evidenceUrl ? 'Foto Evidence Terlampir' : 'Belum Ada Foto Evidence'}
                        </div>
                        <div className={requiresPhotoAndReason ? 'text-rose-700 font-semibold' : 'text-slate-500'}>
                          {requiresPhotoAndReason
                            ? 'WAJIB ambil/upload foto karena ada Unmatch / Gap / Bad Stock'
                            : 'Opsional jika stok & SLOC sudah Match'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCameraOpen(true)}
                      className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl flex items-center gap-2 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{evidenceUrl ? 'Ganti Foto' : 'Ambil / Upload Foto'}</span>
                    </button>
                  </div>
                </div>

                {/* Sticky Bottom Action Bar (Save Input vs Submit Counting) */}
                {isFieldCounter && (
                  <div className="sticky bottom-18 lg:bottom-2 z-20 bg-white/95 backdrop-blur-md border border-sky-300 rounded-2xl p-3 shadow-lg flex items-center gap-3">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveOrSubmit(true)}
                      className="flex-1 h-12 px-4 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-900 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 border border-sky-300 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      <span>Save Input (Draft Batch)</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveOrSubmit(false)}
                      className="flex-1 h-12 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      <span>{saving ? 'Menyimpan...' : 'Submit Counting'}</span>
                    </button>
                  </div>
                )}

                {/* Immutable Batch / Transaction History Card */}
                <div className="bg-white rounded-3xl border border-sky-200 p-5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <History className="w-4 h-4 text-sky-600" />
                      <span>Riwayat Input &amp; Validasi TA ({historyTx.length})</span>
                    </h4>
                    <span className="text-xs text-slate-500">Data lama tidak tertimpa</span>
                  </div>

                  {historyLoading ? (
                    <p className="text-xs text-slate-500 py-3">Memuat riwayat...</p>
                  ) : historyTx.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">Belum ada input counting tersimpan untuk assignment ini.</p>
                  ) : (
                    <div className="space-y-2">
                      {historyTx.map((tx) => {
                        const reasonNote = [tx.remarks, tx.unmatchReason, tx.badStockReason].filter(Boolean).join(' · ');
                        return (
                          <div
                            key={tx.countingId}
                            className="p-3 rounded-2xl bg-sky-50/70 border border-sky-200 text-xs flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="space-y-1">
                              <div className="font-mono font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                                <span>
                                  {tx.countingId} · v{tx.versionNo} · {tx.isDraft ? 'DRAFT BATCH' : `SUBMITTED (${tx.result})`}
                                </span>
                                {tx.latestAudit && (
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] ${
                                      tx.latestAudit.validationStatus === 'APPROVED'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : tx.latestAudit.validationStatus === 'RECOUNT_REQUIRED'
                                        ? 'bg-amber-100 text-amber-900'
                                        : 'bg-slate-200 text-slate-800'
                                    }`}
                                  >
                                    TA: {tx.latestAudit.validationStatus}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                {tx.countedByAvatar ? (
                                  <img
                                    src={tx.countedByAvatar}
                                    alt={tx.countedByName || 'Counter'}
                                    referrerPolicy="no-referrer"
                                    className="w-4 h-4 rounded-full object-cover border border-sky-300"
                                  />
                                ) : (
                                  <span className="w-4 h-4 rounded-full bg-slate-800 text-white text-[8px] font-bold flex items-center justify-center">
                                    {(tx.countedByName || 'MP').slice(0, 2).toUpperCase()}
                                  </span>
                                )}
                                <span className="font-semibold text-slate-800">{tx.countedByName || '-'}</span>
                                {tx.countedByRole && (
                                  <span className="px-1.5 py-0.5 rounded bg-white border border-sky-200 text-[9px] font-bold uppercase text-sky-800">
                                    {OFFICIAL_ROLES[normalizeRole(tx.countedByRole)]?.shortLabel || tx.countedByRole}
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-600">
                                Good: <strong className="tabular-nums">{tx.fisikGood}</strong> · Bad:{' '}
                                <strong className="tabular-nums">{tx.fisikBad}</strong> · Sales:{' '}
                                <strong className="tabular-nums">{tx.salesQty}</strong> · Total:{' '}
                                <strong className="tabular-nums">{tx.totalFisik}</strong> · Batch: {tx.batchCode || '-'}
                              </div>
                              {reasonNote && (
                                <div className="text-[11px] text-slate-700 bg-white/80 px-2 py-1 rounded-lg border border-sky-100">
                                  <strong>Alasan:</strong> {reasonNote}
                                </div>
                              )}
                              {tx.latestAudit?.auditNotes && (
                                <div className="text-[11px] text-indigo-700">
                                  Catatan TA: {tx.latestAudit.auditNotes}
                                </div>
                              )}
                            </div>
                            <div className="text-right font-mono tabular-nums">
                              <div
                                className={`font-bold ${
                                  tx.variance === 0
                                    ? 'text-emerald-700'
                                    : tx.variance > 0
                                    ? 'text-blue-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                Gap: {tx.variance > 0 ? `+${tx.variance} (LBH)` : tx.variance < 0 ? `${tx.variance} (LDP)` : '0'}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center justify-end gap-1 mt-0.5">
                                <Clock className="w-3 h-3" />
                                <span>{formatWibTimestamp(tx.submittedAt || tx.createdAt)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Camera Evidence Modal */}
      {selectedAsg && (
        <CameraEvidenceModal
          isOpen={isCameraOpen}
          onClose={() => setIsCameraOpen(false)}
          sku={selectedAsg.sku}
          sloc={slocActual || selectedAsg.sloc}
          initialPhotoUrl={evidenceUrl}
          onSavePhoto={async (dataUrl, geo) => {
            setEvidenceUrl(dataUrl);
            if (geo) setGeoLocation(geo);
          }}
        />
      )}

      {/* Evidence Photo Lightbox */}
      {previewEvidenceTx && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="text-xs font-mono text-sky-300">{previewEvidenceTx.sku}</div>
                <div className="text-sm font-bold">{previewEvidenceTx.productName || previewEvidenceTx.countingId}</div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewEvidenceTx(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2">
              {previewEvidenceTx.evidenceUrl && (
                <img
                  src={previewEvidenceTx.evidenceUrl}
                  alt="Evidence"
                  className="w-full max-h-[60vh] object-contain rounded-2xl border border-slate-200 bg-slate-50"
                />
              )}
              <div className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <strong>Alasan:</strong>{' '}
                {[previewEvidenceTx.remarks, previewEvidenceTx.unmatchReason, previewEvidenceTx.badStockReason]
                  .filter(Boolean)
                  .join(' · ') || '-'}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Barcode / QR Scanner Modal */}
      {isScannerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanBarcode className="w-5 h-5 text-sky-400" />
                <div>
                  <div className="text-sm font-bold">Scan Barcode / QR SKU</div>
                  <div className="text-[11px] text-slate-400">Otomatis memilih tugas counting yang cocok</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsScannerOpen(false)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="rounded-2xl overflow-hidden bg-slate-950 aspect-video relative border border-slate-800">
                <video ref={scanVideoRef} className="w-full h-full object-cover" playsInline muted />
              </div>
              <p className="text-xs text-slate-600 font-medium">{scannerStatus}</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyScannedBarcode(manualScanCode);
                }}
                className="flex items-center gap-2 pt-1"
              >
                <input
                  type="text"
                  value={manualScanCode}
                  onChange={(e) => setManualScanCode(e.target.value)}
                  placeholder="Atau ketik / tembak scanner USB SKU..."
                  className="flex-1 min-h-[44px] px-3 py-2 bg-sky-50 border border-sky-200 rounded-xl text-xs font-mono text-slate-900"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cari
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Req Schedule Modal (IC / QA / SK -> Leader HUB) */}
      {isReqScheduleOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full overflow-hidden shadow-2xl border border-slate-200 my-auto">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarPlus className="w-5 h-5 text-sky-400" />
                <div>
                  <div className="text-sm font-bold">Req Schedule Counting ke Leader HUB</div>
                  <div className="text-[11px] text-slate-400">
                    Pilih SKU Random atau Manual (bebas &gt;250 SKU, maks 5.000)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsReqScheduleOpen(false)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitScheduleRequest} className="p-5 space-y-4 text-xs text-slate-900">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tanggal Target Counting</label>
                  <input
                    type="date"
                    required
                    value={reqDate}
                    onChange={(e) => setReqDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Shift Kerja</label>
                  <select
                    value={reqShift}
                    onChange={(e) => setReqShift(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  >
                    <option value="Shift Pagi">Shift Pagi</option>
                    <option value="Shift Siang">Shift Siang</option>
                    <option value="Shift Malam">Shift Malam</option>
                  </select>
                </div>

                {userRole !== 'ic' && userRole !== 'qa' && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Role Pelaksana</label>
                    <select
                      value={reqMpRole}
                      onChange={(e) => setReqMpRole(e.target.value as 'ic' | 'qa')}
                      className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                    >
                      <option value="ic">IC (DRY)</option>
                      <option value="qa">QA (Perishable)</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Filter Kategori</label>
                  <select
                    value={userRole === 'ic' || reqMpRole === 'ic' ? 'DRY' : reqProductFilter}
                    disabled={userRole === 'ic' || reqMpRole === 'ic'}
                    onChange={(e) => setReqProductFilter(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold disabled:opacity-60"
                  >
                    <option value="DRY">DRY</option>
                    <option value="ALL">Semua Perishable</option>
                    <option value="FRESH">FRESH</option>
                    <option value="FROZEN">FROZEN</option>
                    <option value="CHILLER">CHILLER</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Metode Pemilihan SKU</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReqSelectionMode('RANDOM')}
                    className={`min-h-[42px] rounded-xl font-bold border cursor-pointer ${
                      reqSelectionMode === 'RANDOM'
                        ? 'bg-indigo-600 text-white border-indigo-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    Acak Random N SKU
                  </button>
                  <button
                    type="button"
                    onClick={() => setReqSelectionMode('MANUAL')}
                    className={`min-h-[42px] rounded-xl font-bold border cursor-pointer ${
                      reqSelectionMode === 'MANUAL'
                        ? 'bg-indigo-600 text-white border-indigo-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    Tulis Daftar SKU Manual
                  </button>
                </div>
              </div>

              {reqSelectionMode === 'RANDOM' ? (
                <div className="space-y-2">
                  <label className="block font-bold text-slate-700">
                    Jumlah SKU yang Diajukan (Bisa &gt;250 SKU, maks 5.000)
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[50, 100, 300, 500, 1000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setReqCount(preset)}
                        className={`px-2.5 py-1.5 rounded-lg font-mono font-bold border cursor-pointer ${
                          reqCount === preset
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      value={reqCount}
                      onChange={(e) => setReqCount(Math.min(5000, Math.max(1, Number(e.target.value) || 50)))}
                      className="w-28 min-h-[38px] px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Daftar Kode SKU (pisahkan dengan koma atau baris baru)
                  </label>
                  <textarea
                    rows={3}
                    value={reqManualSkus}
                    onChange={(e) => setReqManualSkus(e.target.value)}
                    placeholder="Contoh: SKU001, SKU002, SKU003..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Catatan ke Leader (Opsional)</label>
                <input
                  type="text"
                  value={reqNotes}
                  onChange={(e) => setReqNotes(e.target.value)}
                  placeholder="Misal: Fokus area chiller rak depan / rak fast moving..."
                  className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <button
                type="submit"
                disabled={submittingReq}
                className="w-full min-h-[46px] py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl cursor-pointer disabled:opacity-50"
              >
                {submittingReq ? 'Mengirim ke Leader...' : 'Kirim Req Schedule ke Leader'}
              </button>

              {myScheduleRequests.length > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-2 max-h-44 overflow-y-auto">
                  <div className="font-bold text-slate-700">Riwayat Req Schedule Saya ({myScheduleRequests.length})</div>
                  {myScheduleRequests.slice(0, 6).map((r) => (
                    <div key={r.requestId} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-slate-900 truncate">
                          {r.requestedDate} · {r.shiftName} · {r.requestedCount} SKU ({r.selectionMode})
                        </div>
                        {r.reviewedBy && (
                          <div className="text-[10px] text-slate-500">Diproses oleh: {r.reviewedBy}</div>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] shrink-0 ${
                          r.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
