import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  X,
  UploadCloud,
  CheckCircle2,
  Image as ImageIcon,
  Check,
  AlertCircle,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { formatWibTimestamp } from '../utils/appsheetSync';

interface CameraEvidenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  sku: string;
  sloc: string;
  initialPhotoUrl?: string;
  onSavePhoto: (photoDataUrl: string, geoLocation?: string) => Promise<void>;
}

interface GeoCoordsState {
  lat: number;
  lon: number;
  accuracy: number;
  capturedAtWib: string;
}

export const CameraEvidenceModal: React.FC<CameraEvidenceModalProps> = ({
  isOpen,
  onClose,
  sku,
  sloc,
  initialPhotoUrl,
  onSavePhoto,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(initialPhotoUrl || null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [geoState, setGeoState] = useState<GeoCoordsState | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const fetchHighAccuracyGeo = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Browser/HP tidak mendukung GPS.');
      return;
    }
    setGeoLoading(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoState({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lon: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
          capturedAtWib: formatWibTimestamp(new Date()),
        });
        setGeoLoading(false);
      },
      (err) => {
        setGeoError(
          err.code === 1
            ? 'Izin lokasi GPS ditolak. Aktifkan GPS biar koordinat nempel di foto.'
            : 'Sinyal GPS belum ngunci, coba refresh lokasi.'
        );
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
    );
  }, []);

  useEffect(() => {
    if (isOpen) {
      setPhotoPreview(initialPhotoUrl || null);
      fetchHighAccuracyGeo();
    } else {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        setStream(null);
      }
      setIsCameraActive(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const burnWatermarkOnCanvas = (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number
  ) => {
    const barHeight = Math.max(54, Math.round(height * 0.13));
    ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
    ctx.fillRect(0, height - barHeight, width, barHeight);

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, height - barHeight, width, 2);

    const wibStamp = formatWibTimestamp(new Date());
    const gpsLabel = geoState
      ? `GPS: ${geoState.lat}, ${geoState.lon} (±${geoState.accuracy}m)`
      : 'GPS: Lokasi tidak terkunci';

    const fontSizeTitle = Math.max(12, Math.round(barHeight * 0.27));
    const fontSizeSub = Math.max(10, Math.round(barHeight * 0.22));

    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 ${fontSizeTitle}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `${wibStamp} | SKU: ${sku} | SLOC: ${sloc}`,
      14,
      height - barHeight + barHeight * 0.34
    );

    ctx.fillStyle = geoState ? '#34d399' : '#fbbf24';
    ctx.font = `600 ${fontSizeSub}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(
      `${gpsLabel} · TA HUB DCC JBG`,
      14,
      height - barHeight + barHeight * 0.72
    );
  };

  const startCamera = async () => {
    setCameraError(null);
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'environment',
        },
        audio: false,
      });

      setStream(mediaStream);
      setIsCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
    } catch (err: any) {
      console.warn('Camera error:', err);
      setCameraError('Kamera tidak bisa dibuka langsung. Upload aja foto dari galeri HP lu.');
      setIsCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      setStream(null);
    }
    setIsCameraActive(false);
  };

  const captureSnapshot = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 960;
    canvas.height = video.videoHeight || 540;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    burnWatermarkOnCanvas(ctx, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    setPhotoPreview(dataUrl);
    stopCamera();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDimension = 1080;
        let { width, height } = img;

        if (width > height && width > maxDimension) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else if (height > maxDimension) {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          burnWatermarkOnCanvas(ctx, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.78);
          setPhotoPreview(compressed);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const geoLocationString = geoState ? `${geoState.lat},${geoState.lon} (±${geoState.accuracy}m)` : undefined;

  const handleSave = async () => {
    if (!photoPreview) {
      setCameraError('Jepret atau pilih foto bukti dulu sebelum disimpan.');
      return;
    }

    setIsSaving(true);
    setCameraError(null);
    try {
      await onSavePhoto(photoPreview, geoLocationString);
      onClose();
    } catch (e: any) {
      setCameraError(`Gagal simpan foto: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 rounded-3xl max-w-lg w-full shadow-2xl border border-slate-800 text-slate-100 overflow-hidden my-auto flex flex-col font-sans">
        {/* Header */}
        <div className="bg-slate-950 p-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-blue-600/20 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm sm:text-base text-white truncate">
                Foto Bukti + Stamp GPS &amp; WIB
              </h3>
              <p className="text-xs text-slate-400 truncate">
                SKU: <strong className="text-white font-mono">{sku}</strong> &bull; SLOC:{' '}
                <strong className="text-blue-400 font-mono">{sloc}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-3.5">
          {/* Live High-Accuracy GPS Status Bar */}
          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <MapPin className={`w-3.5 h-3.5 shrink-0 ${geoState ? 'text-emerald-400' : 'text-amber-400'}`} />
              <span className="truncate font-mono text-slate-200">
                {geoLoading
                  ? 'Mengunci koordinat GPS akurat...'
                  : geoState
                  ? `${geoState.lat}, ${geoState.lon} (±${geoState.accuracy}m)`
                  : geoError || 'Menunggu GPS...'}
              </span>
            </div>
            <button
              type="button"
              onClick={fetchHighAccuracyGeo}
              disabled={geoLoading}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              title="Refresh koordinat GPS"
            >
              <RefreshCw className={`w-3 h-3 ${geoLoading ? 'animate-spin' : ''}`} />
              <span>GPS</span>
            </button>
          </div>

          {cameraError && (
            <div className="p-3 bg-amber-950/50 border border-amber-800/60 rounded-xl text-xs text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}

          {/* Viewport: Live Camera vs Captured Image */}
          <div className="w-full bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden aspect-video relative flex items-center justify-center shadow-inner">
            {isCameraActive ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                className="w-full h-full object-cover"
              />
            ) : photoPreview ? (
              <img
                src={photoPreview}
                alt="Evidence Preview"
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="text-center p-6 text-slate-500 space-y-2">
                <ImageIcon className="w-10 h-10 text-slate-700 mx-auto" />
                <p className="text-xs">Belum ada foto bukti. Timestamp WIB &amp; GPS otomatis nempel pas dijepret/upload.</p>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2">
            {!isCameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="min-h-[44px] py-2.5 px-3 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                <span>Buka Kamera</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={captureSnapshot}
                className="min-h-[44px] py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span>Jepret Sekarang</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl border border-slate-700 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Pilih dari Galeri</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileUpload}
            />
          </div>

          {/* Save Button */}
          {photoPreview && (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="w-full min-h-[46px] py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs sm:text-sm rounded-xl shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSaving ? 'Lagi nyimpen foto...' : 'Simpan Foto Bukti'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
