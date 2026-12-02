import React, { useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { UserProfile, RoleType } from '../types';
import { ASTRO_HUBS, isSuperAdmin } from '../utils/astroHubs';
import { apiFetch } from '../utils/dccApi';
import { Shield, User, Building2, KeyRound, CheckCircle2, Sparkles } from 'lucide-react';

interface AuthOnboardingModalProps {
  isOpen: boolean;
  currentUser: FirebaseUser | null;
  onCompleteOnboarding: (profile: UserProfile) => void;
}

export const AuthOnboardingModal: React.FC<AuthOnboardingModalProps> = ({
  isOpen,
  currentUser,
  onCompleteOnboarding,
}) => {
  const [fullName, setFullName] = useState(currentUser?.displayName || '');
  const [hubCode, setHubCode] = useState('JBG');
  const [role, setRole] = useState<RoleType>('ic');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !currentUser) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('Nama lengkap wajib diisi!');
      return;
    }
    if (pin.trim().length < 4) {
      setError('PIN minimal 4 digit.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const hubObj = ASTRO_HUBS.find((h) => h.code === hubCode) || { code: hubCode, name: `Hub ${hubCode}` };
      const superUser = isSuperAdmin(currentUser.email);

      // Register authoritatively in Cloud SQL PostgreSQL
      const apiRes = await apiFetch<{ user: any }>('/api/dcc/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          requestedRole: role,
          hubCode: hubObj.code,
          hubName: hubObj.name,
          pin: pin.trim(),
        }),
      });

      const savedSql = apiRes.user;
      const profile: UserProfile = {
        uid: currentUser.uid,
        email: currentUser.email || '',
        fullName: savedSql.fullName || fullName.trim(),
        displayName: savedSql.displayName || fullName.trim(),
        role: savedSql.role,
        requestedRole: savedSql.requestedRole,
        hubCode: savedSql.hubCode || hubObj.code,
        hubName: savedSql.hubName || hubObj.name,
        photoUrl: currentUser.photoURL || undefined,
        isApproved: superUser ? true : Boolean(savedSql.isApproved),
        isActive: savedSql.isActive !== false,
        createdAt: new Date().toISOString(),
      };

      // Mirror non-sensitive profile metadata to Firestore dcc_users
      const userDocRef = doc(db, 'dcc_users', currentUser.uid);
      await setDoc(userDocRef, profile, { merge: true });

      onCompleteOnboarding(profile);
    } catch (err: any) {
      setError(`Gagal menyimpan registrasi: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-lg p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-blue-600/20 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-center gap-4 mb-6">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/30 p-2">
            <img src="/icon.svg" alt="Astro" className="w-full h-full object-contain" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              Lengkapi Biodata Staff
              <Sparkles className="w-4 h-4 text-amber-400" />
            </h2>
            <p className="text-xs text-slate-400">
              Akun <span className="text-blue-300 font-medium">{currentUser.email}</span> akan diverifikasi oleh Super Admin sebelum aktif.
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-300 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-blue-400" />
              <span>Nama Lengkap (Sesuai Absen)</span>
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Contoh: Muhammad Aji Mulyanto"
              required
              className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs transition-all"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-300 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-teal-400" />
              <span>Hub Operasional</span>
            </label>
            <select
              value={hubCode}
              onChange={(e) => setHubCode(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs transition-all"
            >
              {ASTRO_HUBS.map((h) => (
                <option key={h.code} value={h.code}>
                  {h.name} ({h.code})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-300 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-indigo-400" />
              <span>Pengajuan Role</span>
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as RoleType)}
              className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs transition-all font-semibold"
            >
              <option value="ic">IC (Counting DRY)</option>
              <option value="qa">QA (Counting FRESH / FROZEN / CHILLER)</option>
              <option value="ta_mobile">Technical Audit Hub JBG (Audit Lapangan)</option>
              <option value="leader_hub">Leader HUB (Stocklist &amp; Leader Pull)</option>
              <option value="ta_leader">TA Leader (Validasi &amp; Monitoring TA)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>PIN Keamanan (4-6 Digit)</span>
            </label>
            <input
              type="password"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Minimal 4 digit"
              required
              className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs tracking-widest font-mono"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition-all shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 text-xs cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{loading ? 'Mengirim Pengajuan...' : 'Kirim Pengajuan Akun'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
