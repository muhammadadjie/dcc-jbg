import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ScanBarcode,
  Truck,
  Layers,
  RefreshCw,
  Search,
  Camera,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Trash2,
  Eye,
  X,
  ArrowRight,
  MapPin,
  PackagePlus,
  PackageCheck,
} from 'lucide-react';
import {
  MasterSkuRecord,
  OfficialRole,
  ProductType,
  WarehouseScanLogRecord,
  WarehouseScanMode,
} from '../types';
import { apiFetch } from '../utils/dccApi';
import { evaluateWmsShelfLife } from '../utils/rolePermissions';
import { exportWarehouseScansToExcel, formatWibTimestamp } from '../utils/appsheetSync';
import { ProductImage } from './ProductImage';
import { CameraEvidenceModal } from './CameraEvidenceModal';

interface WarehouseOpsViewProps {
  hubCode: string;
  userRole: OfficialRole;
  userName: string;
  initialMode?: WarehouseScanMode;
  onSwitchToCounting?: () => void;
}

const MODE_META: Record<
  WarehouseScanMode,
  {
    title: string;
    subtitle: string;
    badge: string;
    wmsContext: 'INBOUND_WMS' | 'SALES_DISPLAY';
    defaultFrom: string;
    defaultTo: string;
  }
> = {
  INBOUND: {
    title: 'Scan Inbound',
    subtitle: 'Terima barang datang dari DC/Vendor — otomatis cek standar ED Inbound WMS (DRY 90h / Perishable 30h).',
    badge: 'Gate Inbound',
    wmsContext: 'INBOUND_WMS',
    defaultFrom: 'DOCK-INBOUND',
    defaultTo: 'STAGING-IN',
  },
  PUTAWAY: {
    title: 'Scan Putaway',
    subtitle: 'Masukin barang dari Staging ke Rak SLOC tujuan biar posisi gudang & sistem klop.',
    badge: 'Staging → Rak',
    wmsContext: 'INBOUND_WMS',
    defaultFrom: 'STAGING-IN',
    defaultTo: '',
  },
  REPLENISH: {
    title: 'Scan Replenish',
    subtitle: 'Isi ulang stok dari Gudang Reserve/Bulk ke Rak Picking Display + cek kelayakan umur Sales (14h).',
    badge: 'Reserve → Display',
    wmsContext: 'SALES_DISPLAY',
    defaultFrom: 'BULK-RESERVE',
    defaultTo: '',
  },
};

export const WarehouseOpsView: React.FC<WarehouseOpsViewProps> = ({
  hubCode,
  userRole,
  userName,
  initialMode = 'INBOUND',
  onSwitchToCounting,
}) => {
  const [scanMode, setScanMode] = useState<WarehouseScanMode>(initialMode);
  const [skuQuery, setSkuQuery] = useState('');
  const [skuMatches, setSkuMatches] = useState<MasterSkuRecord[]>([]);
  const [searchingSku, setSearchingSku] = useState(false);

  // Active scan payload
  const [sku, setSku] = useState('');
  const [productName, setProductName] = useState('');
  const [productType, setProductType] = useState<ProductType>('DRY');
  const [slocFrom, setSlocFrom] = useState('DOCK-INBOUND');
  const [slocTo, setSlocTo] = useState('STAGING-IN');
  const [qty, setQty] = useState(1);
  const [expiredDate, setExpiredDate] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [geoLocation, setGeoLocation] = useState('');

  // History log & filters
  const [scans, setScans] = useState<WarehouseScanLogRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logModeFilter, setLogModeFilter] = useState<'ALL' | WarehouseScanMode>('ALL');
  const [logSearch, setLogSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<WarehouseScanLogRecord | null>(null);

  // Camera & Barcode Scanner
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerStatus, setScannerStatus] = useState('');
  const [manualScanCode, setManualScanCode] = useState('');
  const scanVideoRef = useRef<HTMLVideoElement | null>(null);

  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);

  const canDeleteScan =
    userRole === 'super_admin' || userRole === 'leader_hub' || userRole === 'ta_leader';

  const loadScans = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const qs = new URLSearchParams({ hubCode: hubCode || 'JBG' });
      if (logModeFilter !== 'ALL') qs.set('scanMode', logModeFilter);
      if (logSearch.trim()) qs.set('search', logSearch.trim());
      const res = await apiFetch<{ scans: WarehouseScanLogRecord[] }>(
        `/api/dcc/warehouse-scans?${qs.toString()}`
      );
      setScans(res.scans || []);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal narik log scan WMS.' });
    } finally {
      setLoadingLogs(false);
    }
  }, [hubCode, logModeFilter, logSearch]);

  useEffect(() => {
    loadScans();
  }, [loadScans]);

  const handleModeSwitch = (next: WarehouseScanMode) => {
    setScanMode(next);
    setSlocFrom(MODE_META[next].defaultFrom);
    if (!sku) setSlocTo(MODE_META[next].defaultTo);
  };

  useEffect(() => {
    if (initialMode) {
      handleModeSwitch(initialMode);
    }
  }, [initialMode]);

  const lookupSkuInMaster = async (keyword: string) => {
    const q = keyword.trim();
    if (!q) {
      setSkuMatches([]);
      return;
    }
    setSearchingSku(true);
    try {
      const res = await apiFetch<{ items?: MasterSkuRecord[]; rows?: MasterSkuRecord[] }>(
        `/api/dcc/master-skus?hubCode=${encodeURIComponent(hubCode || 'JBG')}&search=${encodeURIComponent(q)}&limit=15`
      );
      const list = res.items || res.rows || [];
      setSkuMatches(list);
      const exact = list.find(
        (m) =>
          m.sku.toLowerCase() === q.toLowerCase() ||
          (m.barcode || '').toLowerCase() === q.toLowerCase()
      );
      if (exact) {
        selectMasterItem(exact);
      }
    } catch {
      setSkuMatches([]);
    } finally {
      setSearchingSku(false);
    }
  };

  const selectMasterItem = (item: MasterSkuRecord) => {
    setSku(item.sku);
    setProductName(item.productName);
    setProductType((item.productType as ProductType) || 'DRY');
    if (scanMode === 'INBOUND') {
      setSlocFrom('DOCK-INBOUND');
      setSlocTo(item.sloc || 'STAGING-IN');
    } else if (scanMode === 'PUTAWAY') {
      setSlocFrom('STAGING-IN');
      setSlocTo(item.sloc || '');
    } else {
      setSlocFrom('BULK-RESERVE');
      setSlocTo(item.sloc || '');
    }
    setSkuMatches([]);
    setNotice({
      type: 'success',
      text: `Ketemu! ${item.sku} — ${item.productName} (SLOC Sistem: ${item.sloc})`,
    });
  };

  // Barcode camera scanner
  useEffect(() => {
    if (!isScannerOpen) return;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startScanner = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setScannerStatus('Kamera gak kedeteksi nih. Ketik aja SKU / Barcode manual di bawah ya.');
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
          setScannerStatus('Kamera nyala, tapi browser belum support auto-scan. Ketik SKU/Barcode di bawah.');
          return;
        }
        const detector = new BarcodeDetectorCtor({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'],
        });
        setScannerStatus('Arahin kamera ke barcode barang atau QR rak SLOC...');
        const tick = async () => {
          if (cancelled || !scanVideoRef.current) return;
          try {
            if (scanVideoRef.current.readyState >= 2) {
              const detected = await detector.detect(scanVideoRef.current);
              if (detected?.length && detected[0]?.rawValue) {
                const code = String(detected[0].rawValue);
                setIsScannerOpen(false);
                setSkuQuery(code);
                setSku(code);
                await lookupSkuInMaster(code);
                return;
              }
            }
          } catch {
            // keep scanning
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setScannerStatus('Izin kamera ketolak. Pakai scanner USB atau ketik SKU manual di bawah.');
      }
    };
    startScanner();
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [isScannerOpen]);

  const wmsEval = useMemo(
    () =>
      evaluateWmsShelfLife({
        expiredDate,
        productType,
        wmsContext: MODE_META[scanMode].wmsContext,
        fisikBad: 0,
      }),
    [expiredDate, productType, scanMode]
  );

  const handleSubmitScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sku.trim() || !slocTo.trim()) {
      setNotice({ type: 'error', text: 'SKU sama SLOC Tujuan wajib diisi dulu ya bro!' });
      return;
    }
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ scan: WarehouseScanLogRecord }>('/api/dcc/warehouse-scans', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          scanMode,
          sku: sku.trim().toUpperCase(),
          productName: productName.trim() || sku.trim().toUpperCase(),
          productType,
          slocFrom: slocFrom.trim().toUpperCase(),
          slocTo: slocTo.trim().toUpperCase(),
          qty,
          expiredDate: expiredDate || undefined,
          notes: notes.trim(),
          photoUrl: photoUrl || undefined,
          geoLocation: geoLocation || undefined,
        }),
      });
      setNotice({
        type: wmsEval.isSafe ? 'success' : 'warning',
        text: `Berhasil! ${res.scan.scanMode} ${res.scan.sku} (${res.scan.qty} Pcs → ${res.scan.slocTo}) tercatat. Status ED: ${res.scan.shelfLifeDecision}`,
      });
      setSku('');
      setProductName('');
      setSkuQuery('');
      setQty(1);
      setExpiredDate('');
      setNotes('');
      setPhotoUrl('');
      await loadScans();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal nyimpen log scan WMS.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteScan = async (scanId: string) => {
    try {
      await apiFetch(`/api/dcc/warehouse-scans/${encodeURIComponent(scanId)}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNotice({ type: 'success', text: `Log scan ${scanId} udah dihapus.` });
      await loadScans();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="space-y-5 text-slate-900">
      {/* Astro Crew Mode Switcher Bar */}
      <div className="bg-slate-900 rounded-2xl p-2 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="px-2.5 py-1 text-[11px] font-bold text-slate-400">ASTRO CREW MODE:</span>
        {onSwitchToCounting && (
          <button
            type="button"
            onClick={onSwitchToCounting}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <PackageCheck className="w-4 h-4 text-sky-400" />
            <span>Mode DCC Counting</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => handleModeSwitch('INBOUND')}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer ${
            scanMode === 'INBOUND' ? 'bg-emerald-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Mode Inbound</span>
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch('PUTAWAY')}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer ${
            scanMode === 'PUTAWAY' ? 'bg-sky-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Mode Putaway Task</span>
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch('REPLENISH')}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer ${
            scanMode === 'REPLENISH' ? 'bg-purple-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
          }`}
        >
          <PackagePlus className="w-4 h-4" />
          <span>Mode Replenish</span>
        </button>
      </div>

      {/* Header */}
      <div className="bg-slate-900 rounded-3xl p-5 sm:p-6 text-white border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-300 font-semibold">
            <span>HUB {hubCode}</span>
            <span aria-hidden="true">·</span>
            <span>Mode Terpisah dari DCC Counting</span>
            <span aria-hidden="true">·</span>
            <span>{userName}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold mt-1 flex items-center gap-2">
            <ScanBarcode className="w-6 h-6 text-sky-400" />
            <span>Scan WMS: Inbound, Putaway &amp; Replenish</span>
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Alur barang gudang terpisah total biar gak ganggu tugas opname Counting lu. Otomatis cek standar ED WMS &amp; Sales!
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={scans.length === 0}
            onClick={() => exportWarehouseScansToExcel(scans, hubCode)}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer disabled:opacity-40"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Excel WMS (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={loadScans}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loadingLogs ? 'animate-spin' : ''}`} />
            <span>Segerin</span>
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(Object.keys(MODE_META) as WarehouseScanMode[]).map((mode) => {
          const meta = MODE_META[mode];
          const active = scanMode === mode;
          const Icon = mode === 'INBOUND' ? Truck : mode === 'PUTAWAY' ? Layers : PackagePlus;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => handleModeSwitch(mode)}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                  : 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Icon className={`w-4 h-4 ${active ? 'text-sky-400' : 'text-blue-600'}`} />
                  <span>{meta.title}</span>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    active ? 'bg-sky-500/20 text-sky-300' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {meta.badge}
                </span>
              </div>
              <p className={`text-xs mt-1.5 leading-snug ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                {meta.subtitle}
              </p>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : notice.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Scan Form */}
        <form
          onSubmit={handleSubmitScan}
          className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900">
              Form {MODE_META[scanMode].title}
            </h3>
            <button
              type="button"
              onClick={() => {
                setScannerStatus('Nyalain kamera scanner...');
                setIsScannerOpen(true);
              }}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <ScanBarcode className="w-4 h-4 text-sky-400" />
              <span>Scan Barcode</span>
            </button>
          </div>

          {/* Lookup Master SKU / Barcode */}
          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">Cari SKU / Tembak Barcode Scanner</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={skuQuery}
                  onChange={(e) => setSkuQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      lookupSkuInMaster(skuQuery);
                    }
                  }}
                  placeholder="Ketik SKU, Barcode, atau Nama Produk..."
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => lookupSkuInMaster(skuQuery)}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl cursor-pointer"
              >
                {searchingSku ? '...' : 'Cari'}
              </button>
            </div>

            {skuMatches.length > 0 && (
              <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-slate-50">
                {skuMatches.map((m) => (
                  <button
                    key={m.stockKey}
                    type="button"
                    onClick={() => selectMasterItem(m)}
                    className="w-full p-2.5 text-left hover:bg-blue-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <ProductImage sku={m.sku} productName={m.productName} productType={m.productType} imageUrl={m.imageUrl} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono font-bold text-slate-900">{m.sku} · {m.sloc}</div>
                      <div className="text-slate-600 truncate">{m.productName}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">SKU *</label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="SKU..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tipe Produk</label>
              <select
                value={productType}
                onChange={(e) => setProductType(e.target.value as ProductType)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
              >
                <option value="DRY">DRY</option>
                <option value="FRESH">FRESH</option>
                <option value="FROZEN">FROZEN</option>
                <option value="CHILLER">CHILLER</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Nama Produk</label>
              <input
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Nama barang..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">SLOC Asal</label>
              <input
                type="text"
                value={slocFrom}
                onChange={(e) => setSlocFrom(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">SLOC Tujuan *</label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-blue-600 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={slocTo}
                  onChange={(e) => setSlocTo(e.target.value.toUpperCase())}
                  placeholder="Mis. L1-AMD-F4"
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Qty Pcs *</label>
              <input
                type="number"
                min={1}
                required
                value={qty}
                onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono tabular-nums font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Expired Date</label>
              <input
                type="date"
                value={expiredDate}
                onChange={(e) => setExpiredDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>
          </div>

          {/* Live Smart WMS Shelf Life Evaluation */}
          <div
            className={`p-3 rounded-2xl border ${
              wmsEval.isSafe
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}
          >
            <div className="font-bold">
              {wmsEval.decisionLabel} (Min: {wmsEval.requiredMinDays}h)
            </div>
            <div className="text-[11px] mt-0.5">{wmsEval.guidance}</div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Catatan (Opsional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="No DO / batch / kondisi kardus..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsCameraOpen(true)}
              className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>{photoUrl ? 'Ganti Foto GPS' : 'Foto + GPS'}</span>
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span>{submitting ? 'Nyimpen...' : `Catat ${MODE_META[scanMode].title}`}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>

        {/* Right: Live Scan Log Table */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs font-bold">
              {(['ALL', 'INBOUND', 'PUTAWAY', 'REPLENISH'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLogModeFilter(m)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    logModeFilter === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {m === 'ALL' ? `Semua (${scans.length})` : m}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter log SKU / SLOC..."
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-200 font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-3">Mode &amp; Waktu WIB</th>
                  <th className="p-3">SKU &amp; Produk</th>
                  <th className="p-3">SLOC Pindah</th>
                  <th className="p-3 text-right">Qty</th>
                  <th className="p-3">Keputusan ED WMS</th>
                  <th className="p-3 text-center">Foto / Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingLogs ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      Narik riwayat scan WMS...
                    </td>
                  </tr>
                ) : scans.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      Belum ada aktivitas scan {logModeFilter === 'ALL' ? 'WMS' : logModeFilter} di Hub {hubCode}.
                    </td>
                  </tr>
                ) : (
                  scans.map((s) => (
                    <tr key={s.scanId} className="hover:bg-slate-50">
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                            s.scanMode === 'INBOUND'
                              ? 'bg-blue-100 text-blue-800'
                              : s.scanMode === 'PUTAWAY'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-purple-100 text-purple-800'
                          }`}
                        >
                          {s.scanMode}
                        </span>
                        <div className="text-[10px] font-mono text-slate-500 mt-1">
                          {formatWibTimestamp(s.createdAt)}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-mono font-bold text-slate-900">{s.sku}</div>
                        <div className="text-slate-600 line-clamp-1 max-w-[180px]">{s.productName}</div>
                        <div className="text-[10px] text-slate-400">Oleh: {s.scannedByName || '-'}</div>
                      </td>
                      <td className="p-3 font-mono text-[11px]">
                        <div>{s.slocFrom || '-'} &rarr;</div>
                        <div className="font-bold text-blue-700">{s.slocTo}</div>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold">{s.qty}</td>
                      <td className="p-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                            s.shelfLifeDecision.includes('Aman')
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {s.shelfLifeDecision}
                        </span>
                        {s.expiredDate && (
                          <div className="text-[10px] font-mono text-slate-500 mt-0.5">ED: {s.expiredDate}</div>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {s.photoUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewPhoto(s)}
                              className="p-1.5 bg-slate-100 hover:bg-blue-100 rounded-lg text-slate-700 cursor-pointer"
                              title="Lihat Foto"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteScan &&
                            (confirmDeleteId === s.scanId ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteScan(s.scanId)}
                                  className="px-2 py-1 bg-rose-600 text-white rounded text-[10px] font-bold cursor-pointer"
                                >
                                  Yakin?
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 bg-slate-200 text-slate-700 rounded text-[10px] font-bold cursor-pointer"
                                >
                                  Gak
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(s.scanId)}
                                className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg cursor-pointer"
                                title="Hapus Log Scan"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Camera GPS Watermark Modal */}
      <CameraEvidenceModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        sku={sku || 'WMS-SCAN'}
        sloc={slocTo || slocFrom || 'HUB'}
        initialPhotoUrl={photoUrl}
        onSavePhoto={async (dataUrl, geo) => {
          setPhotoUrl(dataUrl);
          if (geo) setGeoLocation(geo);
        }}
      />

      {/* Barcode Camera Modal */}
      {isScannerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanBarcode className="w-5 h-5 text-sky-400" />
                <div>
                  <div className="text-sm font-bold">Scan Barcode {MODE_META[scanMode].title}</div>
                  <div className="text-[11px] text-slate-400">Langsung cari SKU di Master Hub</div>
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
                  const code = manualScanCode.trim();
                  if (!code) return;
                  setIsScannerOpen(false);
                  setSkuQuery(code);
                  setSku(code.toUpperCase());
                  setManualScanCode('');
                  lookupSkuInMaster(code);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={manualScanCode}
                  onChange={(e) => setManualScanCode(e.target.value)}
                  placeholder="Ketik atau tembak scanner USB..."
                  className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono"
                />
                <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold cursor-pointer">
                  Gas
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Photo Preview Lightbox */}
      {previewPhoto && previewPhoto.photoUrl && (
        <div
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4 cursor-pointer"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="font-mono">{previewPhoto.scanMode} · {previewPhoto.sku}</span>
              <button type="button" onClick={() => setPreviewPhoto(null)} className="p-1 bg-slate-100 rounded-lg cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={previewPhoto.photoUrl} alt="Foto WMS" className="w-full max-h-[65vh] object-contain rounded-xl bg-slate-100" />
            {previewPhoto.geoLocation && (
              <div className="text-[11px] font-mono text-slate-500">GPS: {previewPhoto.geoLocation}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
