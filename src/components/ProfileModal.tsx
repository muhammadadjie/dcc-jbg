import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  User,
  Moon,
  Sun,
  CheckCircle2,
  LogOut,
  Save,
  Sparkles,
  Camera,
  RefreshCw,
  AlertCircle,
  Link2,
} from 'lucide-react';
import { UserProfile } from '../types';
import { ASTRO_HUBS, isSuperAdmin } from '../utils/astroHubs';
import { triggerErrorHaptic, triggerSuccessHaptic } from '../utils/haptics';

export interface ProfileUpdatePayload {
  fullName: string;
  username?: string;
  avatarUrl?: string | null;
  hubCode: string;
  hubName: string;
  department?: string;
  bio?: string;
  pin?: string;
}

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  currentUser: any;
  currentHubCode: string;
  onSwitchHub: (hubCode: string, hubName: string) => Promise<void>;
  onUpdateProfile: (payload: ProfileUpdatePayload) => Promise<void>;
  onSignOut: () => Promise<void>;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

async function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar valid.'));
      img.onload = () => {
        const maxSide = 320;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  currentUser,
  currentHubCode,
  onSwitchHub,
  onUpdateProfile,
  onSignOut,
  darkMode,
  onToggleDarkMode,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [editDepartment, setEditDepartment] = useState('Warehouse Operations');
  const [editBio, setEditBio] = useState('');
  const [editPin, setEditPin] = useState('');
  const [selectedHub, setSelectedHub] = useState('JBG');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeForm, setShakeForm] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setEditName(userProfile?.fullName || currentUser?.displayName || '');
    setEditUsername(userProfile?.username || '');
    setEditAvatarUrl(userProfile?.avatarUrl || userProfile?.photoUrl || currentUser?.photoURL || '');
    setEditDepartment(userProfile?.department || 'Warehouse Operations');
    setEditBio(userProfile?.bio || '');
    setEditPin('');
    setSelectedHub(currentHubCode || userProfile?.hubCode || 'JBG');
    setErrorMsg(null);
    setSaveSuccess(false);
  }, [isOpen, userProfile, currentUser, currentHubCode]);

  if (!isOpen) return null;

  const activeEmail = userProfile?.email || currentUser?.email || '';
  const isSuper = isSuperAdmin(activeEmail);

  const triggerFormError = (msg: string) => {
    setErrorMsg(msg);
    setShakeForm(true);
    triggerErrorHaptic();
    setTimeout(() => setShakeForm(false), 400);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressAvatarFile(file);
      setEditAvatarUrl(dataUrl);
      setErrorMsg(null);
      triggerSuccessHaptic();
    } catch (err: any) {
      triggerFormError(err?.message || 'Gagal memproses foto profil.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaveSuccess(false);

    if (editName.trim().length < 2) {
      triggerFormError('Nama lengkap minimal 2 karakter.');
      return;
    }
    if (editUsername.trim() && editUsername.trim().length < 3) {
      triggerFormError('Username minimal 3 karakter.');
      return;
    }
    if (editPin.trim() && !/^\d{4,8}$/.test(editPin.trim())) {
      triggerFormError('PIN baru harus berupa 4 sampai 8 digit angka.');
      return;
    }

    const hubObj = ASTRO_HUBS.find((h) => h.code === selectedHub);
    const nextHubCode = hubObj?.code || selectedHub || 'JBG';
    const nextHubName = hubObj?.name || userProfile?.hubName || 'Hub Jombang (JBG)';

    setIsSaving(true);
    try {
      if (hubObj && nextHubCode !== currentHubCode) {
        await onSwitchHub(nextHubCode, nextHubName);
      }
      await onUpdateProfile({
        fullName: editName.trim(),
        username: editUsername.trim() || undefined,
        avatarUrl: editAvatarUrl.trim() || null,
        hubCode: nextHubCode,
        hubName: nextHubName,
        department: editDepartment.trim() || 'Warehouse Operations',
        bio: editBio.trim(),
        pin: editPin.trim() || undefined,
      });
      setEditPin('');
      setSaveSuccess(true);
      triggerSuccessHaptic();
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err: any) {
      triggerFormError(err?.message || 'Gagal menyimpan profil.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSwitchAccount = async () => {
    await onSignOut();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div
        className={`bg-slate-900 border border-slate-800 text-white w-full max-w-xl rounded-3xl overflow-hidden flex flex-col my-auto max-h-[92vh] ${
          shakeForm ? 'animate-input-shake' : ''
        }`}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center">
              <User className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold">Profil Saya &amp; Ganti Akun</h2>
              <p className="text-xs text-slate-400">Foto, Nama, Username &amp; Lokasi Hub</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal profil"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Avatar + Identity Card */}
          <div className="bg-slate-800/80 rounded-2xl p-4 border border-slate-700/80 flex items-center gap-4">
            <div className="relative shrink-0">
              <div className="w-16 h-16 rounded-2xl bg-blue-600 flex items-center justify-center text-xl font-black text-white overflow-hidden border border-slate-600">
                {editAvatarUrl ? (
                  <img
                    src={editAvatarUrl}
                    alt={editName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  (editName || 'MP').slice(0, 2).toUpperCase()
                )}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload foto profil baru"
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 flex items-center justify-center border-2 border-slate-900 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-base text-white truncate">
                  {editName || 'Staff Hub'}
                </span>
                {isSuper && (
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-purple-400" />
                    Super Admin
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 truncate">
                {editUsername ? `@${editUsername} · ` : ''}
                {activeEmail}
              </p>

              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 border border-blue-500/30">
                  Role: {userProfile?.role || 'ic'}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Hub: {selectedHub}
                </span>
                <button
                  type="button"
                  onClick={() => setShowUrlInput((prev) => !prev)}
                  className="text-[10px] font-semibold text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
                >
                  <Link2 className="w-3 h-3" />
                  <span>{showUrlInput ? 'Tutup URL Foto' : 'URL Foto'}</span>
                </button>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {showUrlInput && (
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Link Foto Profil (https://)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={editAvatarUrl.startsWith('data:') ? '' : editAvatarUrl}
                  onChange={(e) => setEditAvatarUrl(e.target.value)}
                  placeholder="https://contoh.com/foto-profil.jpg"
                  className="flex-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {editAvatarUrl && (
                  <button
                    type="button"
                    onClick={() => setEditAvatarUrl('')}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-xs text-rose-300 cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Form Settings */}
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Nama Lengkap / Tampilan
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Username Login
                </label>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                  placeholder="misal: budi.jbg"
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs sm:text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Lokasi Hub Operasional
                </label>
                <select
                  value={selectedHub}
                  onChange={(e) => setSelectedHub(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {ASTRO_HUBS.map((hub) => (
                    <option key={hub.code} value={hub.code}>
                      [{hub.code}] {hub.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Divisi / Bagian
                </label>
                <input
                  type="text"
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  placeholder="Warehouse Operations"
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Catatan Profil / Shift Info
              </label>
              <input
                type="text"
                maxLength={140}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                placeholder="Misal: PIC Dry Area L1 · Shift Pagi"
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Ubah PIN Login (4–8 Digit, kosongkan bila tidak ganti)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={editPin}
                onChange={(e) => setEditPin(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="••••••"
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono tracking-widest"
              />
            </div>

            {/* Appearance Toggle */}
            <div className="flex items-center justify-between p-3 bg-slate-800 rounded-xl border border-slate-700">
              <div className="flex items-center gap-2">
                {darkMode ? (
                  <Moon className="w-4 h-4 text-blue-400" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-400" />
                )}
                <div>
                  <span className="text-xs font-bold block text-white">Mode Tampilan</span>
                  <span className="text-[11px] text-slate-400">
                    {darkMode ? 'Mode Gelap (Dark Theme)' : 'Mode Terang (Light Theme)'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onToggleDarkMode}
                className="min-h-[38px] px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg text-white transition-colors cursor-pointer"
              >
                {darkMode ? 'Ganti Terang' : 'Ganti Gelap'}
              </button>
            </div>

            {/* Save & Account Switch Buttons */}
            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 min-h-[44px] py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <span>Menyimpan...</span>
                ) : saveSuccess ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                    <span>Profil Tersimpan!</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Simpan Perubahan</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleSwitchAccount}
                className="min-h-[44px] py-3 px-4 bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Ganti Akun</span>
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[44px] py-3 px-4 bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
