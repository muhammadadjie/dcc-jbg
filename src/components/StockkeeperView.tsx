import React, { useState, useEffect, useRef } from 'react';
import {
  Smartphone,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Camera,
  ChevronRight,
  ArrowLeft,
  RefreshCw,
  Plus,
  Minus as MinusIcon,
  X,
  Boxes,
  HelpCircle,
  Calendar,
  Save,
  Check,
  ShieldAlert,
  Info,
  Trash2,
  UploadCloud
} from 'lucide-react';
import { DccTask, TaskCondition, SlocMatchStatus, MsltcStatus, SkuBatchEntry } from '../types';
import { BAD_STOCK_REASONS, UNMATCH_SLOC_REASONS, decodeSlocCode } from '../utils/slocDecoder';
import { getRemainingJakartaDays } from '../utils/rolePermissions';
import { CameraEvidenceModal } from './CameraEvidenceModal';
import { ProductImage } from './ProductImage';
import { triggerErrorHaptic } from '../utils/haptics';

interface StockkeeperViewProps {
  tasks: DccTask[];
  onScreenTask: (
    taskId: string,
    actualQty: number,
    variance: number,
    condition: TaskCondition,
    fisikGood: number,
    fisikBad: number,
    salesQty: number,
    slocMatchStatus: SlocMatchStatus,
    unmatchReason: string,
    expiredDate: string,
    remainingMsltcDays: number | null,
    msltcStatus: MsltcStatus,
    badStockReason: string,
    notes: string,
    evidencePhotoUrl?: string,
    workingTimestamp?: string,
    entries?: SkuBatchEntry[]
  ) => Promise<void>;
  userName: string;
  onOpenSlocGuide: (sloc?: string) => void;
}

export const StockkeeperView: React.FC<StockkeeperViewProps> = ({
  tasks,
  onScreenTask,
  userName,
  onOpenSlocGuide,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'pending' | 'completed' | 'all'>('pending');
  const [selectedTask, setSelectedTask] = useState<DccTask | null>(null);

  // Detail SKU Form States (Matching Mobile Screenshots)
  const [fisikGood, setFisikGood] = useState<number>(0);
  const [fisikBad, setFisikBad] = useState<number>(0);
  const [salesQty, setSalesQty] = useState<number>(0);

  const [slocMatchStatus, setSlocMatchStatus] = useState<SlocMatchStatus>('Match');
  const [unmatchReason, setUnmatchReason] = useState<string>('');

  const [expiredDate, setExpiredDate] = useState<string>('');
  const [msltcStatus, setMsltcStatus] = useState<MsltcStatus>('SKU Aman');
  const [badStockReason, setBadStockReason] = useState<string>('');

  const [notes, setNotes] = useState<string>('');
  const [evidencePhotoUrl, setEvidencePhotoUrl] = useState<string>('');
  const [isWatermarking, setIsWatermarking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [sohTimestamp, setSohTimestamp] = useState<string>('');
  const [entries, setEntries] = useState<SkuBatchEntry[]>([]);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Filter tasks
  const filteredTasks = tasks.filter((task) => {
    const matchesSearch =
      task.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.sloc.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (task.productName && task.productName.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;

    if (filterTab === 'pending') return task.status === 'Belum';
    if (filterTab === 'completed') return task.status === 'Sudah';
    return true;
  });

  const pendingCount = tasks.filter((t) => t.status === 'Belum').length;
  const completedCount = tasks.filter((t) => t.status === 'Sudah').length;

  const handleOpenDetailSku = (task: DccTask) => {
    setSelectedTask(task);
    setEntries(task.entries || []);
    setSaveSuccessMsg(null);
    const now = new Date();
    setSohTimestamp(
      now.toLocaleDateString('id-ID') +
        ' ' +
        now.toLocaleTimeString('id-ID', { hour12: false })
    );

    if (task.entries && task.entries.length > 0) {
      // Form ready for next batch entry
      setFisikGood(0);
      setFisikBad(0);
      setSalesQty(0);
      setExpiredDate('');
      setEvidencePhotoUrl('');
      setNotes('');
      setSlocMatchStatus('Match');
      setUnmatchReason('');
      setMsltcStatus('SKU Aman');
      setBadStockReason('');
    } else {
      const initialGood = task.fisikGood !== undefined ? task.fisikGood : task.status === 'Sudah' ? task.actualQty || 0 : 0;
      setFisikGood(initialGood);
      setFisikBad(task.fisikBad || 0);
      setSalesQty(task.salesQty || 0);
      setSlocMatchStatus(task.slocMatchStatus || (task.condition === 'Unmatch' ? 'Unmatch' : 'Match'));
      setUnmatchReason(task.unmatchReason || '');
      setExpiredDate(task.expiredDate || '');
      setMsltcStatus(task.msltcStatus || 'SKU Aman');
      setBadStockReason(task.badStockReason || '');
      setNotes(task.notes || '');
      setEvidencePhotoUrl(task.evidencePhotoUrl || '');
    }
  };

  const handleCloseDetail = () => {
    setSelectedTask(null);
    setSaveSuccessMsg(null);
    setActionErrorMsg(null);
  };

  // Calculate remaining MSLTC days from expiredDate using Asia/Jakarta calendar days
  const remainingDays = getRemainingJakartaDays(expiredDate);

  // Accumulated Calculations from entries + current stepper inputs
  const currentBatchTotal = fisikGood + fisikBad + salesQty;
  const entriesTotalGood = entries.reduce((s, e) => s + (e.fisikGood || 0), 0);
  const entriesTotalBad = entries.reduce((s, e) => s + (e.fisikBad || 0), 0);
  const entriesTotalSales = entries.reduce((s, e) => s + (e.salesQty || 0), 0);

  const accumulatedGood = entriesTotalGood + (currentBatchTotal > 0 ? fisikGood : (entries.length === 0 ? fisikGood : 0));
  const accumulatedBad = entriesTotalBad + (currentBatchTotal > 0 ? fisikBad : (entries.length === 0 ? fisikBad : 0));
  const accumulatedSales = entriesTotalSales + (currentBatchTotal > 0 ? salesQty : (entries.length === 0 ? salesQty : 0));
  const totalFisik = accumulatedGood + accumulatedBad + accumulatedSales;

  const availableSistem = selectedTask?.systemQty || 0;
  const selisih = totalFisik - availableSistem;

  // Auto SO Today status
  const isSoAman = selisih === 0 && slocMatchStatus === 'Match' && msltcStatus === 'SKU Aman';

  // Photo upload with automated watermark (Hub JBG, SLOC, SKU, User, Timestamp)
  const handlePhotoUploadWithWatermark = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0] || !selectedTask) return;
    const file = e.target.files[0];
    const reader = new FileReader();

    setIsWatermarking(true);
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = img.width;
        canvas.height = img.height;

        ctx.drawImage(img, 0, 0);

        const bannerHeight = Math.max(80, Math.floor(img.height * 0.16));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(0, img.height - bannerHeight, img.width, bannerHeight);

        const fontSize = Math.max(16, Math.floor(bannerHeight * 0.22));
        ctx.fillStyle = '#38bdf8';
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.fillText(`HUB JOMBANG (JBG) · EVIDENCE AUDIT DCC`, 20, img.height - bannerHeight + fontSize + 8);

        ctx.fillStyle = '#ffffff';
        ctx.font = `${Math.floor(fontSize * 0.9)}px sans-serif`;
        ctx.fillText(`SKU: ${selectedTask.sku} | SLOC: ${selectedTask.sloc}`, 20, img.height - bannerHeight + fontSize * 2 + 14);

        ctx.fillStyle = '#fde047';
        const timeNow = new Date().toLocaleString('id-ID');
        ctx.fillText(`Petugas: ${userName} | Waktu: ${timeNow}`, 20, img.height - bannerHeight + fontSize * 3 + 18);

        const watermarkedUrl = canvas.toDataURL('image/jpeg', 0.88);
        setEvidencePhotoUrl(watermarkedUrl);
        setIsWatermarking(false);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Submit screening input (NEVER auto-exits; lets user click Back when ready)
  const handleSaveInput = async () => {
    if (!selectedTask) return;
    setActionErrorMsg(null);

    if (currentBatchTotal === 0 && entries.length === 0) {
      triggerErrorHaptic();
      setActionErrorMsg('Mohon masukkan jumlah fisik (Fisik Good, Fisik Bad, atau Sales).');
      return;
    }

    if (currentBatchTotal > 0) {
      if (slocMatchStatus === 'Unmatch' && !unmatchReason) {
        triggerErrorHaptic();
        setActionErrorMsg('WAJIB memilih Opsi Reason Unmatch SLOC!');
        return;
      }
      if (slocMatchStatus === 'Unmatch' && !evidencePhotoUrl) {
        triggerErrorHaptic();
        setActionErrorMsg('WAJIB melampirkan foto evidence fisik & lokasi/label rak untuk kondisi Unmatch SLOC!');
        return;
      }

      if (msltcStatus === 'SKU Bad' && !badStockReason) {
        triggerErrorHaptic();
        setActionErrorMsg('WAJIB memilih Opsi Reason Bad Stock / Bad MSLTC!');
        return;
      }
      if (msltcStatus === 'SKU Bad' && !evidencePhotoUrl) {
        triggerErrorHaptic();
        setActionErrorMsg('WAJIB melampirkan foto evidence barang rusak/cacat untuk status SKU Bad!');
        return;
      }

      if (selisih !== 0) {
        if (!evidencePhotoUrl) {
          triggerErrorHaptic();
          setActionErrorMsg(
            `Ditemukan Gap ${selisih > 0 ? `+${selisih}` : selisih}. WAJIB melampirkan Foto Bukti (Evidence) sebelum simpan!`
          );
          return;
        }
        if (!notes.trim() && !unmatchReason && !badStockReason) {
          triggerErrorHaptic();
          setActionErrorMsg(
            `Ditemukan Gap ${selisih > 0 ? `+${selisih}` : selisih}. WAJIB isi Catatan/Alasan kenapa terjadi selisih!`
          );
          return;
        }
      }
    }

    setIsSaving(true);
    const nowTime = new Date().toLocaleString('id-ID');

    try {
      let updatedEntries = [...entries];
      if (currentBatchTotal > 0) {
        const newEntry: SkuBatchEntry = {
          id: 'entry-' + Date.now(),
          batchCode: `Batch #${entries.length + 1}`,
          fisikGood,
          fisikBad,
          salesQty,
          totalFisik: currentBatchTotal,
          expiredDate: expiredDate || '-',
          remainingMsltcDays: remainingDays,
          msltcStatus,
          badStockReason: msltcStatus === 'SKU Bad' ? badStockReason : '',
          slocMatchStatus,
          unmatchReason: slocMatchStatus === 'Unmatch' ? unmatchReason : '',
          evidencePhotoUrl,
          notes,
          timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
          savedBy: userName,
        };
        updatedEntries.push(newEntry);
      }

      const finalGood = updatedEntries.reduce((s, e) => s + (e.fisikGood || 0), 0);
      const finalBad = updatedEntries.reduce((s, e) => s + (e.fisikBad || 0), 0);
      const finalSales = updatedEntries.reduce((s, e) => s + (e.salesQty || 0), 0);
      const finalTotal = finalGood + finalBad + finalSales;
      const finalVariance = finalTotal - availableSistem;

      await onScreenTask(
        selectedTask.id,
        finalTotal,
        finalVariance,
        slocMatchStatus,
        finalGood,
        finalBad,
        finalSales,
        slocMatchStatus,
        unmatchReason,
        expiredDate,
        remainingDays,
        msltcStatus,
        badStockReason,
        notes,
        evidencePhotoUrl,
        nowTime,
        updatedEntries
      );

      setEntries(updatedEntries);
      setSaveSuccessMsg(`Data berhasil tersimpan ke server! Total fisik akumulasi: ${finalTotal} pcs (${finalVariance === 0 ? 'PAS Sesuai' : finalVariance < 0 ? `Kurang ${Math.abs(finalVariance)}` : `Lebih +${finalVariance}`}). Anda dapat menambah batch lain atau klik tombol kembali (←).`);

      // Reset form fields for next entry:
      setFisikGood(0);
      setFisikBad(0);
      setSalesQty(0);
      setExpiredDate('');
      setEvidencePhotoUrl('');
      setNotes('');
      // User stays on screen until they tap back
    } catch (err: any) {
      setActionErrorMsg(`Gagal menyimpan input: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  // Delete an individual batch entry from accumulated history
  const handleDeleteEntry = async (entryId: string) => {
    if (!selectedTask || !window.confirm('Hapus batch ini dari akumulasi counting SKU?')) return;
    const updatedEntries = entries.filter((e) => e.id !== entryId);
    const finalGood = updatedEntries.reduce((s, e) => s + (e.fisikGood || 0), 0);
    const finalBad = updatedEntries.reduce((s, e) => s + (e.fisikBad || 0), 0);
    const finalSales = updatedEntries.reduce((s, e) => s + (e.salesQty || 0), 0);
    const finalTotal = finalGood + finalBad + finalSales;
    const finalVariance = finalTotal - availableSistem;
    const nowTime = new Date().toLocaleString('id-ID');

    setIsSaving(true);
    try {
      await onScreenTask(
        selectedTask.id,
        finalTotal,
        finalVariance,
        slocMatchStatus,
        finalGood,
        finalBad,
        finalSales,
        slocMatchStatus,
        unmatchReason,
        expiredDate,
        remainingDays,
        msltcStatus,
        badStockReason,
        notes,
        evidencePhotoUrl,
        nowTime,
        updatedEntries
      );
      setEntries(updatedEntries);
      setSaveSuccessMsg('Batch berhasil dihapus dari akumulasi.');
    } catch (e: any) {
      setActionErrorMsg(`Gagal menghapus batch: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  // If a task is selected, show the EXACT Mobile Detail SKU screen matching the screenshots!
  if (selectedTask) {
    const decoded = decodeSlocCode(selectedTask.sloc);

    return (
      <div className="max-w-md mx-auto bg-slate-50 min-h-screen pb-28 shadow-xl border-x border-slate-200">
        {/* Header matching screenshot */}
        <div className="bg-slate-50 px-4 py-3 flex items-center justify-between border-b border-slate-200 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-500 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <Boxes className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 leading-tight">Detail SKU</h2>
              <span className="text-xs text-slate-500 font-semibold tracking-wide">
                JBG · {selectedTask.sku.replace('JBG-', '')}
              </span>
            </div>
          </div>

          <button
            onClick={handleCloseDetail}
            className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center hover:bg-blue-100 transition-colors shadow-sm"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Green Success / Info Banner on Save */}
          {saveSuccessMsg && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-2.5 shadow-sm animate-fadeIn">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <span className="text-xs font-bold text-emerald-900 block leading-tight">Data Berhasil Tersimpan!</span>
                <p className="text-[11px] text-emerald-700 mt-0.5">{saveSuccessMsg}</p>
              </div>
              <button
                type="button"
                onClick={() => setSaveSuccessMsg(null)}
                className="text-emerald-500 hover:text-emerald-700 p-0.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* List of previously entered batches for this SKU */}
          {entries.length > 0 && (
            <div className="bg-white rounded-3xl p-4 border border-blue-200 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Boxes className="w-4 h-4 text-blue-600" />
                  <h4 className="font-bold text-slate-900 text-xs sm:text-sm">
                    Daftar Batch Terinput ({entries.length} Batch)
                  </h4>
                </div>
                <span className="text-[10px] bg-blue-50 text-blue-700 font-bold px-2 py-0.5 rounded-full border border-blue-100">
                  Total Fisik: {entriesTotalGood + entriesTotalBad + entriesTotalSales} pcs
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Data akumulasi batch &amp; expired yang tersimpan di server untuk SKU ini:
              </p>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {entries.map((entry, idx) => (
                  <div
                    key={entry.id || idx}
                    className="p-2.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-800">{entry.batchCode || `Batch #${idx + 1}`}</span>
                        <span className="text-[10px] text-slate-500">Exp: {entry.expiredDate}</span>
                        {entry.remainingMsltcDays !== null && entry.remainingMsltcDays !== undefined && (
                          <span className={`text-[10px] font-bold ${entry.remainingMsltcDays < 30 ? 'text-rose-600' : 'text-slate-600'}`}>
                            ({entry.remainingMsltcDays} Hari)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600 flex items-center gap-2">
                        <span>Good: <strong className="text-emerald-600">{entry.fisikGood}</strong></span>
                        <span>Bad: <strong className="text-rose-600">{entry.fisikBad}</strong></span>
                        <span>Sales: <strong className="text-blue-600">{entry.salesQty}</strong></span>
                        <span className="text-slate-400 font-mono text-[10px]">· {entry.timestamp}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteEntry(entry.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      title="Hapus batch ini"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Card 1: SKU & SOH Live Summary */}
          <div className="bg-white rounded-3xl p-4 border border-slate-100 shadow-sm space-y-3">
            <div className="flex items-start gap-3">
              <ProductImage
                sku={selectedTask.sku}
                productName={selectedTask.productName}
                sloc={selectedTask.sloc}
                imageUrl={selectedTask.imageUrl}
                size="lg"
                autoResolve
                allowRefresh
              />
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-slate-900 text-sm leading-snug">
                  {selectedTask.productName || selectedTask.sku}
                </h3>
                <p className="text-[11px] text-slate-500 mt-1">
                  {selectedTask.category || 'Quarterly · Reguler'}
                </p>

                {/* SLoc Tag with clickable Decoder */}
                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onOpenSlocGuide(selectedTask.sloc)}
                    className="font-mono text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-lg border border-blue-200 inline-flex items-center gap-1 transition-colors"
                    title="Buka SLOC Decoder Guide"
                  >
                    <span>{selectedTask.sloc}</span>
                    <Info className="w-3 h-3 text-blue-500" />
                  </button>
                </div>

                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      setSohTimestamp(
                        now.toLocaleDateString('id-ID') +
                          ' ' +
                          now.toLocaleTimeString('id-ID', { hour12: false })
                      );
                    }}
                    className="text-xs font-semibold text-blue-600 bg-blue-50/80 px-2.5 py-1 rounded-full border border-blue-200 inline-flex items-center gap-1 hover:bg-blue-100 transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>SOH live</span>
                  </button>
                </div>
              </div>
            </div>

            {/* SO TODAY Status Banner */}
            <div
              className={`p-3 rounded-2xl flex items-center gap-2 text-xs font-bold ${
                isSoAman
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  isSoAman ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                }`}
              />
              <span className="uppercase text-[10px] tracking-wider text-slate-400">SO TODAY:</span>
              <span>{isSoAman ? 'Aman' : 'Tidak Aman'}</span>
            </div>

            {/* Available Sistem Box */}
            <div className="bg-blue-50/50 rounded-2xl p-4 border border-blue-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-white text-blue-600 flex items-center justify-center shadow-sm">
                  <Boxes className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-slate-600 block">
                    Stock Available Sistem
                  </span>
                  <span className="text-2xl font-black text-blue-600">
                    {selectedTask.systemQty}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-3 pt-2.5 border-t border-blue-100">
                <Clock className="w-3 h-3 text-slate-400" />
                <span>Update SOH {sohTimestamp || '11/11/2026 13:24:39'}</span>
              </div>
            </div>
          </div>

          {/* Card 2: Akumulasi counting */}
          <div className="bg-white rounded-3xl p-4 border border-slate-100 shadow-sm flex items-center justify-between">
            <div>
              <h4 className="font-bold text-slate-800 text-sm">Akumulasi counting</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {totalFisik} fisik dari {availableSistem} available sistem
              </p>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">Sisa</span>
              <span className="text-2xl font-black text-amber-500">
                {Math.abs(selisih)}
              </span>
            </div>
          </div>

          {/* Card 3: Kondisi SKU */}
          <div className="bg-white rounded-3xl p-4 border border-slate-100 shadow-sm space-y-4">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">Kondisi SKU</h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Status dipilih staff sesuai kondisi fisik saat counting
              </p>
            </div>

            {/* SLOC Actual * (Match vs Unmatch) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                SLOC Actual *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSlocMatchStatus('Match');
                    setUnmatchReason('');
                  }}
                  className={`py-3 px-4 rounded-2xl font-bold text-xs sm:text-sm transition-all ${
                    slocMatchStatus === 'Match'
                      ? 'bg-blue-50 text-blue-700 border-2 border-blue-600 shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Match
                </button>

                <button
                  type="button"
                  onClick={() => setSlocMatchStatus('Unmatch')}
                  className={`py-3 px-4 rounded-2xl font-bold text-xs sm:text-sm transition-all ${
                    slocMatchStatus === 'Unmatch'
                      ? 'bg-rose-50 text-rose-700 border-2 border-rose-600 shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Unmatch
                </button>
              </div>

              {/* Unmatch Reason Dropdown if Unmatch */}
              {slocMatchStatus === 'Unmatch' && (
                <div className="mt-3 p-3 bg-rose-50 rounded-2xl border border-rose-200 space-y-2 animate-fadeIn">
                  <div className="flex items-center gap-1.5 text-rose-700 font-bold text-xs">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    <span>Wajib Pilih Alasan Unmatch SLOC (Hub JBG):</span>
                  </div>
                  <select
                    value={unmatchReason}
                    onChange={(e) => setUnmatchReason(e.target.value)}
                    required
                    className="w-full p-2.5 text-xs bg-white border border-rose-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500 font-medium text-slate-800"
                  >
                    <option value="">-- Pilih Opsi Reason Unmatch --</option>
                    {UNMATCH_SLOC_REASONS.map((r, i) => (
                      <option key={i} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-rose-600 italic">
                    *Wajib foto evidence yang menampilkan posisi fisik barang &amp; label SLOC rak.
                  </p>
                </div>
              )}
            </div>

            {/* Expired Date * */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Expired Date *
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={expiredDate}
                  onChange={(e) => setExpiredDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
            </div>

            {/* Sisa MSLTC */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Sisa MSLTC
              </label>
              <div className="p-3 bg-slate-100 rounded-2xl text-xs font-semibold text-slate-600">
                {remainingDays !== null ? (
                  <span className={remainingDays < 30 ? 'text-rose-600 font-bold' : 'text-slate-800'}>
                    {remainingDays} Hari (Masa Simpan Layak Toko)
                  </span>
                ) : (
                  'Belum ada tanggal expired'
                )}
              </div>
            </div>

            {/* Status MSLTC * (SKU Aman vs SKU Bad) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Status MSLTC *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMsltcStatus('SKU Aman');
                    setBadStockReason('');
                  }}
                  className={`py-3 px-4 rounded-2xl font-bold text-xs sm:text-sm transition-all ${
                    msltcStatus === 'SKU Aman'
                      ? 'bg-blue-50 text-blue-700 border-2 border-blue-600 shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  SKU Aman
                </button>

                <button
                  type="button"
                  onClick={() => setMsltcStatus('SKU Bad')}
                  className={`py-3 px-4 rounded-2xl font-bold text-xs sm:text-sm transition-all ${
                    msltcStatus === 'SKU Bad'
                      ? 'bg-rose-50 text-rose-700 border-2 border-rose-600 shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  SKU Bad
                </button>
              </div>

              {/* Bad Stock Reason Dropdown if SKU Bad */}
              {msltcStatus === 'SKU Bad' && (
                <div className="mt-3 p-3 bg-rose-50 rounded-2xl border border-rose-200 space-y-2 animate-fadeIn">
                  <div className="flex items-center gap-1.5 text-rose-700 font-bold text-xs">
                    <ShieldAlert className="w-4 h-4 text-rose-600" />
                    <span>Wajib Pilih Alasan Bad Stock / Bad MSLTC:</span>
                  </div>
                  <select
                    value={badStockReason}
                    onChange={(e) => setBadStockReason(e.target.value)}
                    required
                    className="w-full p-2.5 text-xs bg-white border border-rose-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500 font-medium text-slate-800"
                  >
                    <option value="">-- Pilih Opsi Reason Bad Stock --</option>
                    {BAD_STOCK_REASONS.map((r, i) => (
                      <option key={i} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-rose-600 italic">
                    *Wajib foto evidence fisik barang yang mengalami kerusakan/cacat/kadaluarsa.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Card 4: Hasil counting */}
          <div className="bg-white rounded-3xl p-4 border border-slate-100 shadow-sm space-y-4">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">Hasil counting</h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Bisa disimpan beberapa kali untuk batch/expired berbeda
              </p>
            </div>

            {/* Steppers */}
            <div className="space-y-3">
              {/* Fisik Good */}
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-slate-800">Fisik Good</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFisikGood((prev) => Math.max(0, prev - 1))}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center transition-colors"
                  >
                    <MinusIcon className="w-4 h-4" />
                  </button>
                  <span className="w-12 text-center font-bold text-base text-slate-900">
                    {fisikGood}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFisikGood((prev) => prev + 1)}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Fisik Bad */}
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-slate-800">Fisik Bad</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFisikBad((prev) => Math.max(0, prev - 1))}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center transition-colors"
                  >
                    <MinusIcon className="w-4 h-4" />
                  </button>
                  <span className="w-12 text-center font-bold text-base text-slate-900">
                    {fisikBad}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFisikBad((prev) => prev + 1)}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Sales (jika ada) */}
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-slate-800">Sales (jika ada)</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSalesQty((prev) => Math.max(0, prev - 1))}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center transition-colors"
                  >
                    <MinusIcon className="w-4 h-4" />
                  </button>
                  <span className="w-12 text-center font-bold text-base text-slate-900">
                    {salesQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSalesQty((prev) => prev + 1)}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Calculation Breakdown Box (Exact UI from Screenshot) */}
            <div
              className={`p-4 rounded-2xl border ${
                selisih === 0
                  ? 'bg-emerald-50/60 border-emerald-200'
                  : 'bg-rose-50/60 border-rose-200'
              }`}
            >
              <div className="flex justify-between items-start">
                <div className="space-y-1 text-xs">
                  <span
                    className={`font-bold block ${
                      selisih === 0
                        ? 'text-emerald-700'
                        : selisih < 0
                        ? 'text-rose-700'
                        : 'text-blue-700'
                    }`}
                  >
                    {selisih === 0
                      ? 'Pas Sesuai Available Sistem'
                      : selisih < 0
                      ? `Kurang ${Math.abs(selisih)} dari available sistem`
                      : `Lebih +${selisih} dari available sistem`}
                  </span>

                  <div className="text-slate-500 pt-1 space-y-0.5 font-medium text-[11px]">
                    <div className="flex justify-between gap-4">
                      <span>Fisik Good</span>
                      <span className="font-bold text-slate-700">{fisikGood}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>+ Fisik Bad</span>
                      <span className="font-bold text-slate-700">{fisikBad}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>+ Sales</span>
                      <span className="font-bold text-slate-700">{salesQty}</span>
                    </div>
                    <div className="flex justify-between gap-4 pt-1 border-t border-slate-200">
                      <span className="font-bold text-slate-800">Total fisik</span>
                      <span className="font-bold text-slate-900">{totalFisik}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>- Available sistem</span>
                      <span className="font-bold text-slate-700">{availableSistem}</span>
                    </div>
                  </div>
                </div>

                {/* Big Variance Number */}
                <div className="text-right pl-4">
                  <span
                    className={`text-3xl font-black block leading-none ${
                      selisih === 0
                        ? 'text-emerald-600'
                        : selisih < 0
                        ? 'text-rose-600'
                        : 'text-blue-600'
                    }`}
                  >
                    {selisih > 0 ? `+${selisih}` : selisih}
                  </span>
                </div>
              </div>

              {/* Subtitle Comment dengan bahasa santai / kocak anak muda */}
              <div className="mt-3 pt-2 border-t border-slate-200/60">
                <p
                  className={`text-xs font-bold ${
                    selisih === 0
                      ? 'text-emerald-700'
                      : selisih < 0
                      ? 'text-rose-700'
                      : 'text-blue-700'
                  }`}
                >
                  {selisih === 0
                    ? '✨ Mantap jiwa gais! Pas banget sama sistem, TA auto senyum lebar.'
                    : selisih < 0
                    ? `⚠️ Waduh barang kurang ${Math.abs(selisih)} nih! Jujur janggal banget, coba obrak-abrik kolong rak atau cek LDP ya gais.`
                    : `🎉 Anjay ada surplus +${selisih}! Barang lebih nih gais, auto gap plus, cek SLoc sebelah kali aja nyasar.`}
                </p>
                {selisih < 0 && (
                  <p className="text-[10px] text-amber-700 font-medium mt-0.5">
                    💡 Tips anak hub: Kalau emang ga ketemu juga, wajib bikin LDP/LBH ya biar TA DCC MSLTC aman terkendali!
                  </p>
                )}
                {selisih > 0 && (
                  <p className="text-[10px] text-blue-700 font-medium mt-0.5">
                    💡 Tips anak hub: Pastiin bukan barang return atau salah naro bin rak tetangga ya bro!
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Card 5: Alasan & Evidence */}
          <div className="bg-white rounded-3xl p-4 border border-slate-100 shadow-sm space-y-3">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">Alasan &amp; evidence</h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Wajib sesuai kondisi yang dipilih
              </p>
            </div>

            {/* Photo requirement indicator */}
            {slocMatchStatus === 'Match' && msltcStatus === 'SKU Aman' && selisih === 0 ? (
              <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>Kondisi Match &amp; SKU Aman — Foto evidence tidak diwajibkan.</span>
              </div>
            ) : (
              <div className="p-3 bg-rose-50 rounded-2xl border border-rose-200 text-rose-800 text-xs font-bold space-y-1">
                <div className="flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-rose-600 flex-shrink-0" />
                  <span>Foto Bukti &amp; Alasan Wajib Dilampirkan (Gap +/- / Unmatch / Bad Stock):</span>
                </div>
                <p className="text-[10px] text-rose-700 font-normal">
                  Sistem akan otomatis mencetak lokasi rak, SKU, nama akun ({userName}), dan jam pengerjaan pada foto.
                </p>
              </div>
            )}

            {actionErrorMsg && (
              <div className="p-3 bg-rose-100 border border-rose-300 rounded-2xl text-rose-900 text-xs font-bold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span>{actionErrorMsg}</span>
              </div>
            )}

            {/* Notes Textarea */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Catatan / Alasan Selisih {selisih !== 0 ? '(Wajib diisi karena ada Gap)' : '(Opsional)'}:
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Masukkan keterangan detail jika diperlukan..."
                rows={2}
                className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Photo Upload with live Watermark preview */}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCameraModalOpen(true)}
                  className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-2xl flex items-center gap-2 transition-colors shadow-sm cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Buka Kamera Langsung</span>
                </button>

                <label className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-2xl border border-slate-200 cursor-pointer flex items-center gap-2 transition-colors">
                  <UploadCloud className="w-4 h-4 text-slate-600" />
                  <span>Pilih dari Galeri</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUploadWithWatermark}
                    className="hidden"
                  />
                </label>

                {isWatermarking && (
                  <span className="text-xs text-blue-600 font-semibold animate-pulse">
                    Mencetak watermark lokasi &amp; akun...
                  </span>
                )}
              </div>

              {/* Watermarked photo preview */}
              {evidencePhotoUrl && (
                <div className="mt-3 relative rounded-2xl overflow-hidden border border-slate-200 shadow-sm group">
                  <img
                    src={evidencePhotoUrl}
                    alt="Evidence Preview"
                    className="w-full h-44 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setEvidencePhotoUrl('')}
                    className="absolute top-2 right-2 bg-slate-900/80 text-white p-1 rounded-full text-xs hover:bg-rose-600 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-2 left-2 bg-slate-900/90 text-white text-[10px] font-mono px-2 py-0.5 rounded">
                    Watermarked · Hub JBG
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Floating Bottom Action Bar matching screenshot */}
        <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto p-4 bg-white/95 backdrop-blur border-t border-slate-200 z-30 space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveInput}
              disabled={isSaving}
              className="flex-1 py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-sm rounded-2xl shadow-lg shadow-blue-500/25 transition-all flex items-center justify-center gap-2"
            >
              {isSaving ? (
                <span>Menyimpan ke Server...</span>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Simpan input {entries.length > 0 ? `(Batch #${entries.length + 1})` : ''}</span>
                </>
              )}
            </button>

            {entries.length > 0 && (
              <button
                type="button"
                onClick={handleCloseDetail}
                className="px-4 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-2xl border border-slate-200 transition-colors flex items-center gap-1.5"
                title="Selesai dan kembali ke daftar SKU"
              >
                <Check className="w-4 h-4 text-emerald-600" />
                <span>Selesai</span>
              </button>
            )}
          </div>

          <p className="text-[10px] text-slate-400 text-center leading-tight">
            Membuka SKU tidak menulis ke sheet. Anda dapat memasukkan beberapa batch/expired. Klik panah (←) atau tombol Selesai untuk kembali.
          </p>
        </div>

        <CameraEvidenceModal
          isOpen={isCameraModalOpen}
          onClose={() => setIsCameraModalOpen(false)}
          sku={selectedTask.sku}
          sloc={selectedTask.sloc}
          initialPhotoUrl={evidencePhotoUrl}
          onSavePhoto={async (photoDataUrl) => {
            setEvidencePhotoUrl(photoDataUrl);
          }}
        />
      </div>
    );
  }

  // Task List View (Screening Dashboard for Stockkeeper)
  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-blue-700 to-indigo-800 rounded-3xl p-5 text-white shadow-md flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="bg-white/20 text-white text-xs px-2.5 py-0.5 rounded-full font-bold">
              Hub JBG · Mobile Screening
            </span>
            <span className="text-xs text-blue-100">Stockkeeper Operational App</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
            DCC Counting &amp; SLOC Enforcement
          </h2>
          <p className="text-xs text-blue-100/90 mt-0.5 max-w-md">
            Pilih SKU untuk memeriksa kondisi fisik SLoc, kesesuaian sistem, dan upload bukti jika unmatch atau bad stock.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => onOpenSlocGuide()}
            className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-xl border border-white/20 transition-colors flex items-center gap-1.5"
          >
            <Info className="w-4 h-4" />
            <span>Panduan SLOC Decoder V2</span>
          </button>
        </div>
      </div>

      {/* Search & Tabs */}
      <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center gap-3">
        <div className="relative w-full sm:flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari SKU, Nama Barang, atau SLOC..."
            className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          />
        </div>

        <div className="flex items-center gap-1 w-full sm:w-auto bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => setFilterTab('pending')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              filterTab === 'pending'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Antre ({pendingCount})
          </button>
          <button
            onClick={() => setFilterTab('completed')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              filterTab === 'completed'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Selesai ({completedCount})
          </button>
          <button
            onClick={() => setFilterTab('all')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              filterTab === 'all'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua ({tasks.length})
          </button>
        </div>
      </div>

      {/* Task List Cards */}
      <div className="space-y-3">
        {filteredTasks.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 shadow-sm">
            <CheckCircle2 className="w-12 h-12 text-blue-400 mx-auto mb-2 opacity-60" />
            <h3 className="font-bold text-slate-700 text-sm">Tidak ada tugas screening</h3>
            <p className="text-xs text-slate-400 mt-1">
              Semua SKU di filter ini sudah selesai dihitung atau belum ada mainlist yang dimuat.
            </p>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isDone = task.status === 'Sudah';
            const isMatch = task.slocMatchStatus === 'Match' || (!task.slocMatchStatus && task.condition === 'Match');

            return (
              <div
                key={task.id}
                onClick={() => handleOpenDetailSku(task)}
                className={`bg-white rounded-3xl p-4 border transition-all cursor-pointer shadow-sm hover:shadow-md flex items-center justify-between gap-4 ${
                  isDone
                    ? 'border-slate-200 bg-slate-50/40 hover:border-blue-300'
                    : 'border-blue-200 bg-white ring-1 ring-blue-50 hover:border-blue-400'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <ProductImage
                    sku={task.sku}
                    productName={task.productName}
                    sloc={task.sloc}
                    imageUrl={task.imageUrl}
                    size="md"
                    autoResolve
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="font-bold text-slate-900 text-sm tracking-tight truncate">
                        {task.sku}
                      </span>
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        {task.sloc}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 truncate">{task.productName}</p>

                    <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10px]">
                      <span className="font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                        Available: <strong className="text-slate-800">{task.systemQty}</strong>
                      </span>

                      {isDone && (
                        <>
                          <span className="font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                            Fisik: {task.actualQty}
                          </span>

                          <span
                            className={`font-bold px-2 py-0.5 rounded-full ${
                              isMatch
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {task.slocMatchStatus || (isMatch ? 'Match' : 'Unmatch')}
                          </span>

                          {task.msltcStatus && (
                            <span
                              className={`font-bold px-2 py-0.5 rounded ${
                                task.msltcStatus === 'SKU Aman'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {task.msltcStatus}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  <button className="px-3 py-1.5 rounded-xl font-bold text-xs bg-blue-600 text-white flex items-center gap-1 shadow-sm hover:bg-blue-500 transition-colors">
                    <span>{isDone ? 'Edit' : 'Screening'}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
