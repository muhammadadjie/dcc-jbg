import React, { useState } from 'react';
import {
  Users,
  X,
  Search,
  MapPin,
  CheckCircle2,
  Mail,
  AlertTriangle,
} from 'lucide-react';
import { UserProfile, RoleType, OfficialRole } from '../types';
import { ASTRO_HUBS } from '../utils/astroHubs';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { apiFetch } from '../utils/dccApi';
import { normalizeRole, OFFICIAL_ROLES } from '../utils/rolePermissions';

interface TeamRosterModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: UserProfile[];
  currentHubCode: string;
  currentUserRole?: RoleType;
  currentUserId?: string;
  onUpdateUserRoleLocally?: (uid: string, newRole: RoleType) => void;
}

export const TeamRosterModal: React.FC<TeamRosterModalProps> = ({
  isOpen,
  onClose,
  users,
  currentHubCode,
  currentUserRole,
  currentUserId,
  onUpdateUserRoleLocally,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHubFilter, setSelectedHubFilter] = useState('ALL');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState('ALL');
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  if (!isOpen) return null;

  const actorOfficialRole = normalizeRole(currentUserRole);
  const canManageRoles = actorOfficialRole === 'super_admin';

  const handleRoleChange = async (uid: string, newRole: OfficialRole) => {
    setUpdatingUid(uid);
    setFeedback(null);
    try {
      await apiFetch(`/api/dcc/users/${uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole }),
      });
      await updateDoc(doc(db, 'dcc_users', uid), { role: newRole }).catch(() => {});
      if (onUpdateUserRoleLocally) {
        onUpdateUserRoleLocally(uid, newRole);
      }
      setFeedback({ type: 'success', text: `Role berhasil diperbarui menjadi ${OFFICIAL_ROLES[newRole].label}.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal mengubah role.' });
    } finally {
      setUpdatingUid(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const uRole = normalizeRole(u.role, u.email);
    const matchesSearch =
      u.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.hubName && u.hubName.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;
    if (selectedHubFilter !== 'ALL' && u.hubCode !== selectedHubFilter) return false;
    if (selectedRoleFilter !== 'ALL' && uRole !== selectedRoleFilter) return false;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 rounded-3xl max-w-5xl w-full shadow-2xl border border-slate-800 text-slate-100 overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-slate-950 p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600/20 border border-blue-500/30 text-blue-400 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base sm:text-lg text-white">
                Direktori Tim Operasional Astro ({users.length} Staff)
              </h3>
              <p className="text-xs text-slate-400">
                {canManageRoles
                  ? 'Super Admin dapat langsung mengatur pemetaan 6 role resmi.'
                  : 'Daftar petugas aktif seluruh Hub Astro.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center border border-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {feedback && (
          <div
            className={`mx-5 mt-4 p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-950/70 border-emerald-700 text-emerald-200'
                : 'bg-rose-950/70 border-rose-700 text-rose-200'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Filter Controls */}
        <div className="p-4 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama petugas, email, atau hub..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedHubFilter}
              onChange={(e) => setSelectedHubFilter(e.target.value)}
              className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-300"
            >
              <option value="ALL">Semua Hub</option>
              {ASTRO_HUBS.map((h) => (
                <option key={h.code} value={h.code}>
                  [{h.code}] {h.name}
                </option>
              ))}
            </select>

            <select
              value={selectedRoleFilter}
              onChange={(e) => setSelectedRoleFilter(e.target.value)}
              className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-300"
            >
              <option value="ALL">Semua Role</option>
              {Object.values(OFFICIAL_ROLES).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* User Cards Grid */}
        <div className="p-5 flex-1 overflow-y-auto max-h-[500px]">
          {filteredUsers.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              Tidak ada petugas yang cocok dengan filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredUsers.map((u) => {
                const isCurrentHub = u.hubCode === currentHubCode;
                const isMe = u.uid === currentUserId;
                const uRole = normalizeRole(u.role, u.email);

                return (
                  <div
                    key={u.uid}
                    className={`p-4 rounded-2xl border ${
                      isCurrentHub
                        ? 'bg-slate-900 border-blue-500/40'
                        : 'bg-slate-950/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
                        {u.fullName.slice(0, 2).toUpperCase()}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="font-bold text-sm text-white truncate">
                            {u.fullName} {isMe && <span className="text-blue-400 font-normal">(Anda)</span>}
                          </h4>
                          {u.isApproved && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </div>

                        <div className="mt-1">
                          {canManageRoles ? (
                            <select
                              value={uRole}
                              disabled={updatingUid === u.uid}
                              onChange={(e) => handleRoleChange(u.uid, e.target.value as OfficialRole)}
                              className="px-2 py-1 rounded-lg bg-slate-800 text-blue-200 border border-slate-700 text-[11px] font-semibold cursor-pointer"
                            >
                              {Object.values(OFFICIAL_ROLES).map((r) => (
                                <option key={r.id} value={r.id} className="bg-slate-900 text-white">
                                  {r.shortLabel}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="text-xs text-slate-400 font-semibold">
                              {OFFICIAL_ROLES[uRole].label}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-1 text-xs text-slate-400">
                      <div className="flex items-center gap-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="font-mono text-slate-300">[{u.hubCode}]</span>
                        <span className="truncate">{u.hubName || 'Hub Jombang (JBG)'}</span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="truncate">{u.email}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
