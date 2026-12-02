import React, { useState, useEffect } from 'react';
import {
  User,
  Clock,
  ChevronRight,
  LogOut,
  AlertCircle,
  RefreshCw,
  KeyRound,
  AtSign,
  Mail,
  UserPlus,
  LogIn,
} from 'lucide-react';
import { UserProfile, RoleType } from '../types';
import { ASTRO_HUBS, isSuperAdmin } from '../utils/astroHubs';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  currentUser: any;
  userProfile: UserProfile | null;
  onSignInGoogle: () => Promise<void>;
  onManualLogin: (identifier: string, pin: string) => Promise<void>;
  onManualRegister: (payload: {
    fullName: string;
    username: string;
    email: string;
    pin: string;
    role: RoleType;
    hubCode: string;
    hubName: string;
  }) => Promise<void>;
  onRegisterProfile: (profileData: {
    fullName: string;
    role: RoleType;
    hubCode: string;
    hubName: string;
    pin: string;
    username?: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
  onRefreshStatus?: () => Promise<void>;
  authNotice?: { type: 'info' | 'error'; text: string } | null;
}

const ROLE_CHOICES: Array<{
  id: RoleType;
  title: string;
  badge: string;
  scope: string;
}> = [
  {
    id: 'ic',
    title: 'IC (Inventory Control)',
    badge: 'DRY',
    scope: 'Fokus Counting DRY, tugas belum/sudah, hasil hitung, Req Schedule & Scan WMS.',
  },
  {
    id: 'qa',
    title: 'QA (Quality Assurance)',
    badge: 'FRESH / FROZEN / CHILLER',
    scope: 'Fokus Counting Perishable, cek ED WMS, hasil hitung, Req Schedule & validasi TA.',
  },
  {
    id: 'ta_mobile',
    title: 'Technical Audit Hub JBG',
    badge: 'TA HUB',
    scope: 'Audit lapangan, cek bukti foto GPS, CLEARED / NOT CLEARED & scan WMS.',
  },
  {
    id: 'leader_hub',
    title: 'Leader HUB',
    badge: 'Komando Hub',
    scope: 'Master SKU, Leader Pull, Approval Req Schedule, BA Online & JBG Chat.',
  },
  {
    id: 'ta_leader',
    title: 'TA Leader',
    badge: 'Koordinator Audit',
    scope: 'Validasi TA, monitor recount, BA Online, laporan akurasi & MSLTC v5.',
  },
];

export const AuthScreen: React.FC<AuthScreenProps> = ({
  currentUser,
  userProfile,
  onSignInGoogle,
  onManualLogin,
  onManualRegister,
  onRegisterProfile,
  onSignOut,
  onRefreshStatus,
  authNotice,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [liveClock, setLiveClock] = useState('');

  useEffect(() => {
    const tick = () => {
      setLiveClock(
        `${new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).format(new Date())} WIB`
      );
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  const initialRole = (() => {
    try {
      const saved = sessionStorage.getItem('dcc_preselected_role');
      if (saved && ROLE_CHOICES.some((r) => r.id === saved)) return saved as RoleType;
    } catch {
      // ignore
    }
    return 'ic' as RoleType;
  })();

  // Manual login state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPin, setLoginPin] = useState('');

  // Manual & Google registration state
  const [fullName, setFullName] = useState(currentUser?.displayName || '');
  const [username, setUsername] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [role, setRole] = useState<RoleType>(initialRole);
  const [selectedHubCode, setSelectedHubCode] = useState('JBG');
  const [pin, setPin] = useState('');

  const handleSelectRole = (nextRole: RoleType) => {
    setRole(nextRole);
    try {
      sessionStorage.setItem('dcc_preselected_role', nextRole);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (currentUser?.displayName && !fullName) {
      setFullName(currentUser.displayName);
    }
  }, [currentUser?.displayName]);

  const handleGoogleClick = async () => {
    setIsSigningIn(true);
    setFormError(null);
    try {
      try {
        sessionStorage.setItem('dcc_preselected_role', role);
      } catch {
        // ignore
      }
      await onSignInGoogle();
    } catch (e: any) {
      setFormError(e?.message || 'Gagal menghubungkan akun Google.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleManualLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!loginIdentifier.trim() || !loginPin.trim()) {
      setFormError('Masukkan Username / Email Google dan PIN Anda.');
      return;
    }
    setIsSubmitting(true);
    try {
      await onManualLogin(loginIdentifier.trim(), loginPin.trim());
    } catch (e: any) {
      setFormError(e?.message || 'Username/Email atau PIN tidak sesuai.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManualRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!fullName.trim()) {
      setFormError('Nama Lengkap wajib diisi.');
      return;
    }
    if (username.trim().length < 3) {
      setFormError('Username minimal 3 karakter.');
      return;
    }
    if (!manualEmail.trim() || !manualEmail.includes('@')) {
      setFormError('Masukkan alamat Email Google yang valid.');
      return;
    }
    if (!/^\d{4,6}$/.test(pin.trim())) {
      setFormError('PIN Keamanan wajib 4 sampai 6 digit angka.');
      return;
    }
    const chosenHub = ASTRO_HUBS.find((h) => h.code === selectedHubCode) || ASTRO_HUBS[0];
    setIsSubmitting(true);
    try {
      await onManualRegister({
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
        email: manualEmail.trim().toLowerCase(),
        pin: pin.trim(),
        role,
        hubCode: chosenHub.code,
        hubName: chosenHub.name,
      });
    } catch (e: any) {
      setFormError(e?.message || 'Gagal mendaftarkan akun manual.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!fullName.trim()) {
      setFormError('Mohon masukkan Nama Lengkap sesuai absen terlebih dahulu.');
      return;
    }
    if (!/^\d{4,6}$/.test(pin.trim())) {
      setFormError('PIN Keamanan wajib 4–6 digit angka.');
      return;
    }
    const chosenHub = ASTRO_HUBS.find((h) => h.code === selectedHubCode) || ASTRO_HUBS[0];

    setIsSubmitting(true);
    try {
      await onRegisterProfile({
        fullName: fullName.trim(),
        role,
        hubCode: chosenHub.code,
        hubName: chosenHub.name,
        pin: pin.trim(),
        username: username.trim() ? username.trim().toLowerCase() : undefined,
      });
    } catch (e: any) {
      setFormError(`Gagal registrasi: ${e?.message || 'Terjadi kesalahan'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckApproval = async () => {
    setIsRefreshing(true);
    try {
      if (onRefreshStatus) {
        await onRefreshStatus();
      } else {
        window.location.reload();
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const activeEmail = userProfile?.email || currentUser?.email || '';
  const isSuper = isSuperAdmin(activeEmail);
  const isDeactivated = Boolean(userProfile && userProfile.isActive === false && !isSuper);
  const hasSession = Boolean(currentUser || userProfile);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between relative overflow-hidden">
      <OfflineIndicator />
      <div className="absolute -top-24 left-1/4 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Top Header Brand */}
      <header className="px-4 sm:px-6 py-4 flex items-center justify-between max-w-5xl mx-auto w-full z-10 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/aistudio/airo-delivery-3d_654c5ecd.png"
            alt="TA HUB DCC JBG 3D Logo"
            className="w-12 h-12 rounded-2xl object-contain shrink-0 drop-shadow-lg animate-astro-float"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-base sm:text-lg tracking-tight text-white truncate">
                TA HUB DCC JBG
              </span>
              <span className="text-[10px] font-bold tracking-wider bg-blue-500/20 text-blue-300 border border-blue-500/30 px-2 py-0.5 rounded-lg">
                JBG HUB
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              Technical Audit Hub — Distribution Center Counting
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-mono tabular-nums text-amber-300 bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-xl">
            {liveClock}
          </span>
          <PWAInstallButton compact />
          {hasSession && (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] text-xs text-slate-300 hover:text-rose-400 transition-colors flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-4 z-10">
        <div className="w-full max-w-2xl bg-slate-900/95 border border-slate-800 backdrop-blur-xl rounded-3xl p-5 sm:p-8 shadow-2xl">
          {!hasSession ? (
            <div className="space-y-5">
              {/* Hero Mascot + Title */}
              <div className="flex flex-col sm:flex-row items-center gap-4 pb-3 border-b border-slate-800">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-gradient-to-br from-blue-600/25 via-slate-800 to-sky-500/20 border border-blue-500/30 flex items-center justify-center p-2 shrink-0 shadow-xl">
                  <img
                    src="/assets/aistudio/airo-delivery-3d_654c5ecd.png"
                    alt="Maskot TA HUB JBG"
                    className="w-full h-full object-contain drop-shadow-xl animate-astro-float"
                  />
                </div>
                <div className="text-center sm:text-left">
                  <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                    TA HUB DCC JBG
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                    Login pakai akun <strong className="text-slate-200">Google</strong> atau{' '}
                    <strong className="text-sky-300">Username + PIN</strong>. Staff baru bisa daftar manual (dengan email Google) atau langsung lewat Google.
                  </p>
                </div>
              </div>

              {/* Dual Auth Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-2xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setFormError(null);
                  }}
                  className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    authTab === 'login'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <LogIn className="w-4 h-4" />
                  <span>Masuk Akun</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setFormError(null);
                  }}
                  className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    authTab === 'register'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Daftar Akun Baru</span>
                </button>
              </div>

              {(authNotice || formError) && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    formError || authNotice?.type === 'error'
                      ? 'bg-rose-950/60 border-rose-700/60 text-rose-200'
                      : 'bg-amber-950/50 border-amber-700/50 text-amber-200'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError || authNotice?.text}</span>
                </div>
              )}

              {authTab === 'login' ? (
                <div className="space-y-5">
                  {/* Manual Login Form: Username / Email + PIN */}
                  <form onSubmit={handleManualLoginSubmit} className="space-y-3 bg-slate-950/70 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-sky-400" />
                        Masuk dengan Username / Email & PIN
                      </span>
                      <span className="text-[11px] text-slate-500">Akun Terdaftar</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Username atau Email Google
                        </label>
                        <div className="relative">
                          <AtSign className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={loginIdentifier}
                            onChange={(e) => setLoginIdentifier(e.target.value)}
                            placeholder="contoh: budi.ic atau budi@gmail.com"
                            className="w-full min-h-[44px] pl-8 pr-3 bg-slate-900 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          PIN Keamanan (4–6 Digit)
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={loginPin}
                          onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, ''))}
                          placeholder="••••"
                          className="w-full min-h-[44px] px-3.5 bg-slate-900 border border-slate-700 rounded-xl text-xs sm:text-sm text-white font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full min-h-[46px] bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs sm:text-sm rounded-xl border border-slate-600 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isSubmitting ? 'Memverifikasi PIN...' : 'Masuk dengan Username & PIN'}
                    </button>
                  </form>

                  <div className="relative flex items-center justify-center">
                    <div className="border-t border-slate-800 w-full" />
                    <span className="bg-slate-900 px-3 text-[11px] text-slate-500 uppercase tracking-wider font-semibold">
                      Atau
                    </span>
                    <div className="border-t border-slate-800 w-full" />
                  </div>

                  {/* Role Preselector + Google Sign In */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                      <span>Pilih Role Operasional (Sebelum Masuk Google)</span>
                      <span className="text-sky-400 uppercase font-mono">{role}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ROLE_CHOICES.map((choice) => {
                        const selected = role === choice.id;
                        return (
                          <button
                            key={choice.id}
                            type="button"
                            onClick={() => handleSelectRole(choice.id)}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              selected
                                ? 'bg-blue-600/20 border-blue-500 text-white'
                                : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-bold text-xs">{choice.title}</span>
                              <span className="text-[10px] font-semibold text-sky-300">{choice.badge}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={handleGoogleClick}
                      disabled={isSigningIn}
                      className="w-full min-h-[48px] px-6 bg-blue-600 hover:bg-blue-500 active:scale-[0.99] transition-all text-white font-bold text-sm rounded-xl shadow-lg shadow-blue-500/20 flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50"
                    >
                      <svg className="w-5 h-5" viewBox="0 0 24 24">
                        <path fill="#ffffff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#ffffff" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#ffffff" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                        <path fill="#ffffff" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                      </svg>
                      <span>{isSigningIn ? 'Menghubungkan Akun...' : 'Masuk Cepat dengan Google'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* REGISTER TAB: Manual Form + Google Quick Register */
                <div className="space-y-4">
                  <form onSubmit={handleManualRegisterSubmit} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">
                          Nama Lengkap (Absensi) *
                        </label>
                        <input
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Contoh: Budi Santoso"
                          required
                          className="w-full min-h-[44px] px-3.5 bg-slate-800/90 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">
                          Username Login *
                        </label>
                        <div className="relative">
                          <AtSign className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={username}
                            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                            placeholder="budi.jbg"
                            required
                            className="w-full min-h-[44px] pl-8 pr-3 bg-slate-800/90 border border-slate-700 rounded-xl text-xs sm:text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">
                          Email Google *
                        </label>
                        <div className="relative">
                          <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="email"
                            value={manualEmail}
                            onChange={(e) => setManualEmail(e.target.value)}
                            placeholder="nama@gmail.com"
                            required
                            className="w-full min-h-[44px] pl-8 pr-3 bg-slate-800/90 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">
                          PIN Keamanan (4–6 Digit) *
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={pin}
                          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                          placeholder="Minimal 4 digit angka"
                          required
                          className="w-full min-h-[44px] px-3.5 bg-slate-800/90 border border-slate-700 rounded-xl text-xs sm:text-sm text-white font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Lokasi Hub Astro *</label>
                      <select
                        value={selectedHubCode}
                        onChange={(e) => setSelectedHubCode(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 bg-slate-800/90 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {ASTRO_HUBS.map((hub) => (
                          <option key={hub.code} value={hub.code}>
                            [{hub.code}] {hub.name} — {hub.city}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5">
                        Pilih Role Operasional *
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {ROLE_CHOICES.map((choice) => {
                          const selected = role === choice.id;
                          return (
                            <button
                              key={choice.id}
                              type="button"
                              onClick={() => handleSelectRole(choice.id)}
                              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                selected
                                  ? 'bg-emerald-600/20 border-emerald-500 text-white'
                                  : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-xs">{choice.title}</span>
                                <span className="text-[10px] font-semibold text-emerald-300">{choice.badge}</span>
                              </div>
                              <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{choice.scope}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full min-h-[48px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span>{isSubmitting ? 'Mendaftarkan Akun...' : 'Daftar Akun Manual Sekarang'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={handleGoogleClick}
                    disabled={isSigningIn}
                    className="w-full min-h-[44px] bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-xl border border-slate-700 cursor-pointer"
                  >
                    {isSigningIn ? 'Menghubungkan Google...' : 'Atau Daftar Langsung via Popup Google'}
                  </button>
                </div>
              )}
            </div>
          ) : currentUser && !userProfile ? (
            /* STEP 2: GOOGLE LOGGED IN BUT NEEDS REGISTRATION */
            <form onSubmit={handleGoogleRegisterSubmit} className="space-y-4">
              <div className="text-center pb-2">
                <div className="w-14 h-14 rounded-2xl bg-blue-600/20 border border-blue-500/30 text-blue-400 mx-auto flex items-center justify-center mb-2">
                  <User className="w-7 h-7" />
                </div>
                <h2 className="text-xl font-bold text-white">Lengkapi Profil Operasional</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Email Google: <strong className="text-blue-400">{currentUser.email}</strong>
                </p>
              </div>

              {(formError || authNotice) && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-700/60 text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError || authNotice?.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Nama Lengkap (Absensi) *
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Muhammad Aji Mulyanto"
                    required
                    className="w-full min-h-[44px] px-3.5 bg-slate-800/90 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Username (Buat Login Manual)
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                    placeholder="Opsional, min 3 huruf"
                    className="w-full min-h-[44px] px-3.5 bg-slate-800/90 border border-slate-700 rounded-xl text-xs sm:text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  Pilih Role Operasional *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ROLE_CHOICES.map((choice) => {
                    const selected = role === choice.id;
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        onClick={() => handleSelectRole(choice.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'bg-blue-600/25 border-blue-500 text-white'
                            : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-xs">{choice.title}</span>
                          <span className="text-[10px] text-sky-300 font-semibold">{choice.badge}</span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">{choice.scope}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Lokasi Hub Astro *</label>
                  <select
                    value={selectedHubCode}
                    onChange={(e) => setSelectedHubCode(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 bg-slate-800/90 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {ASTRO_HUBS.map((hub) => (
                      <option key={hub.code} value={hub.code}>
                        [{hub.code}] {hub.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">PIN Keamanan (4–6 Digit) *</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="Minimal 4 digit"
                    required
                    className="w-full min-h-[44px] px-3.5 bg-slate-800/90 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 tracking-widest font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs sm:text-sm rounded-xl shadow-lg shadow-blue-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span>{isSubmitting ? 'Mengirim Pengajuan...' : 'Kirim Pengajuan Akun'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </form>
          ) : isDeactivated ? (
            <div className="text-center space-y-5">
              <div className="w-16 h-16 rounded-3xl bg-rose-500/20 border border-rose-500/30 text-rose-400 mx-auto flex items-center justify-center">
                <AlertCircle className="w-8 h-8" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">Akses Akun Dinonaktifkan</h2>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  Akun Anda sedang nonaktif. Hubungi Super Admin atau TA Leader Hub JBG untuk aktivasi ulang.
                </p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[44px] bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-xl border border-slate-700 cursor-pointer"
              >
                Keluar Akun
              </button>
            </div>
          ) : userProfile && !userProfile.isApproved && !isSuper ? (
            <div className="text-center space-y-5">
              <div className="w-16 h-16 rounded-3xl bg-amber-500/20 border border-amber-500/30 text-amber-400 mx-auto flex items-center justify-center">
                <Clock className="w-8 h-8 animate-spin" />
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-lg">
                  Menunggu Persetujuan Super Admin
                </span>
                <h2 className="text-xl font-bold text-white mt-2">Registrasi Sedang Ditinjau</h2>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  Pengajuan akses untuk <strong>{userProfile.hubName}</strong> menunggu aktivasi oleh Super Admin.
                </p>
              </div>

              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 text-left text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">Nama Petugas:</span>
                  <span className="text-white font-semibold">{userProfile.fullName}</span>
                </div>
                {userProfile.username && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Username:</span>
                    <span className="text-sky-300 font-mono">@{userProfile.username}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">Role Diajukan:</span>
                  <span className="text-blue-400 font-bold uppercase">{userProfile.requestedRole || userProfile.role}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Hub Tujuan:</span>
                  <span className="text-white font-semibold">{userProfile.hubName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Email Google:</span>
                  <span className="text-slate-300 truncate max-w-[200px]">{userProfile.email}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCheckApproval}
                disabled={isRefreshing}
                className="w-full min-h-[44px] bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Memeriksa...' : 'Periksa Status Persetujuan'}</span>
              </button>
            </div>
          ) : null}
        </div>
      </main>

      <footer className="p-4 text-center text-xs text-slate-500 z-10">
        <p>TA HUB DCC JBG — Full Operational System &bull; HUB Jombang &bull; Asia/Jakarta</p>
      </footer>
    </div>
  );
};
