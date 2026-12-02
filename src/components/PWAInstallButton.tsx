import React, { useState, useEffect } from 'react';
import { Download, Smartphone, WifiOff, X, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showAndroidGuide, setShowAndroidGuide] = useState(false);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
      setIsIOS(iOS);
    }
  }, []);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await promptInstall();
    } else if (isIOS) {
      setShowIOSGuide(true);
    } else {
      setShowAndroidGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install TA HUB DCC JBG di HP / Desktop"
        className={`inline-flex items-center gap-1.5 rounded-lg font-bold transition-all min-h-[38px] ${
          compact
            ? 'px-2.5 py-1.5 text-xs bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/40'
            : 'px-3.5 py-2 text-xs bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-sm'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Install App' : 'Install Aplikasi HP'}</span>
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Share className="w-4 h-4 text-blue-400" />
                <span>Install di iPhone / iPad (Safari)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs text-slate-300 space-y-2 list-decimal pl-4">
              <li>Buka halaman ini menggunakan browser <strong>Safari</strong>.</li>
              <li>Ketuk tombol <strong>Share (Bagikan)</strong> di bar bawah/atas Safari.</li>
              <li>Gulir ke bawah lalu pilih <strong>Add to Home Screen (Tambah ke Layar Utama)</strong>.</li>
              <li>Ketuk <strong>Add</strong> — ikon <strong>TA HUB JBG</strong> siap digunakan seperti aplikasi native.</li>
            </ol>
          </div>
        </div>
      )}

      {showAndroidGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Download className="w-4 h-4 text-emerald-400" />
                <span>Install TA HUB JBG (Android / Chrome)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAndroidGuide(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs text-slate-300 space-y-2 list-decimal pl-4">
              <li>Buka di <strong>Google Chrome</strong> (atau Edge) pada HP Android / Desktop.</li>
              <li>Ketuk menu titik tiga (<strong>⋮</strong>) di pojok kanan atas browser.</li>
              <li>Pilih <strong>Install app / Tambahkan ke layar utama</strong>.</li>
              <li>Aplikasi siap dipakai layar penuh, mendukung download Excel & akses cepat di rak gudang.</li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="bg-amber-950/90 border-b border-amber-600/50 text-amber-200 px-4 py-1.5 text-xs font-semibold flex items-center justify-center gap-2">
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Mode Offline: Koneksi terputus — beberapa aksi sinkronisasi akan tertunda hingga online kembali.</span>
    </div>
  );
};
