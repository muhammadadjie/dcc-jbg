import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Bell,
  Volume2,
  VolumeX,
  Music,
  X,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  ShieldAlert,
  ClipboardCheck,
  Radio,
  Megaphone,
  Upload,
  Send,
  Sparkles,
  EyeOff,
  Eye,
} from 'lucide-react';
import {
  HubMusicStateRecord,
  OfficialRole,
  SystemBroadcastRecord,
  UserPresenceRecord,
} from '../types';
import { apiFetch } from '../utils/dccApi';
import { AppNavTab, OFFICIAL_ROLES } from '../utils/rolePermissions';
import { hubMusicEngine, playNotificationChime } from '../utils/hubAudioEngine';
import { NAV_ITEMS } from './Header';

interface PresenceNotificationBarProps {
  activeTab: AppNavTab;
  hubCode: string;
  userRole: OfficialRole;
  currentUid: string;
  onNavigateTab: (tab: AppNavTab) => void;
}

interface FloatingToast {
  id: string;
  kind: 'CHAT' | 'RECOUNT' | 'ALERT' | 'BROADCAST';
  title: string;
  body: string;
  targetTab: AppNavTab;
}

export const PresenceNotificationBar: React.FC<PresenceNotificationBarProps> = ({
  activeTab,
  hubCode,
  userRole,
  currentUid,
  onNavigateTab,
}) => {
  const [onlineUsers, setOnlineUsers] = useState<UserPresenceRecord[]>([]);
  const [broadcasts, setBroadcasts] = useState<SystemBroadcastRecord[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toasts, setToasts] = useState<FloatingToast[]>([]);
  const [barHidden, setBarHidden] = useState<boolean>(false);
  const [notifMuted, setNotifMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dcc_notif_muted') === '1';
    } catch {
      return false;
    }
  });
  const [musicState, setMusicState] = useState<HubMusicStateRecord | null>(null);
  const [musicMuted, setMusicMuted] = useState<boolean>(hubMusicEngine.isLocalMuted());
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(hubMusicEngine.isAutoplayBlocked());

  // Kendala / Update Web Broadcast Modal
  const [isBroadcastModalOpen, setIsBroadcastModalOpen] = useState(false);
  const [brdCategory, setBrdCategory] = useState<'KENDALA' | 'UPDATE_WEB' | 'PENGUMUMAN'>('KENDALA');
  const [brdTitle, setBrdTitle] = useState('');
  const [brdMessage, setBrdMessage] = useState('');
  const [brdSeverity, setBrdSeverity] = useState<'INFO' | 'WARNING' | 'CRITICAL'>('WARNING');
  const [brdPrompt, setBrdPrompt] = useState('');
  const [brdFileName, setBrdFileName] = useState('');
  const [brdFileDataUrl, setBrdFileDataUrl] = useState('');
  const [brdUseAiSummary, setBrdUseAiSummary] = useState(false);
  const [brdSubmitting, setBrdSubmitting] = useState(false);
  const [brdError, setBrdError] = useState<string | null>(null);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const initialFeedDoneRef = useRef(false);

  const canReleaseWebUpdate =
    userRole === 'super_admin' ||
    userRole === 'leader_hub' ||
    userRole === 'ta_leader' ||
    userRole === 'ta_mobile';

  useEffect(() => {
    return hubMusicEngine.subscribe(() => {
      setMusicMuted(hubMusicEngine.isLocalMuted());
      setAutoplayBlocked(hubMusicEngine.isAutoplayBlocked());
    });
  }, []);

  // Auto-dismiss floating toasts after 6 seconds
  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => {
      setToasts((prev) => prev.slice(1));
    }, 6000);
    return () => clearTimeout(timer);
  }, [toasts]);

  // Send presence heartbeat immediately on tab/hub change & every 15s
  useEffect(() => {
    const tabLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || activeTab;
    const sendHeartbeat = () => {
      apiFetch<{ users: UserPresenceRecord[] }>('/api/dcc/presence', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          activeTab,
          activeTabLabel: tabLabel,
        }),
      })
        .then((res) => {
          if (res.users) setOnlineUsers(res.users);
        })
        .catch(() => {});
    };

    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 15000);
    return () => clearInterval(timer);
  }, [activeTab, hubCode]);

  // Poll live presence & floating notification feed every 10s
  useEffect(() => {
    const pollFeedAndPresence = async () => {
      try {
        const [pRes, fRes] = await Promise.all([
          apiFetch<{ users: UserPresenceRecord[] }>(
            `/api/dcc/presence?hubCode=${encodeURIComponent(hubCode || 'JBG')}`
          ).catch(() => null),
          apiFetch<{
            latestMessages?: Array<{
              messageId: string;
              senderUid: string;
              senderName: string;
              text: string;
              roomId: string;
            }>;
            openRecounts?: Array<{
              recountId: string;
              sku: string;
              reason: string;
            }>;
            flaggedCountings?: Array<{
              countingId: string;
              sku: string;
              countedByName?: string;
            }>;
            systemBroadcasts?: SystemBroadcastRecord[];
          }>(`/api/dcc/notifications/feed?hubCode=${encodeURIComponent(hubCode || 'JBG')}`).catch(() => null),
        ]);

        if (pRes?.users) setOnlineUsers(pRes.users);

        if (fRes) {
          if (fRes.systemBroadcasts) {
            setBroadcasts(fRes.systemBroadcasts);
          }

          const incoming: FloatingToast[] = [];
          (fRes.systemBroadcasts || []).forEach((b) => {
            if (b.createdByUid === currentUid) return;
            const id = `BRD:${b.broadcastId}`;
            if (!seenIdsRef.current.has(id)) {
              seenIdsRef.current.add(id);
              incoming.push({
                id,
                kind: 'BROADCAST',
                title: `[${b.category}] ${b.title}`,
                body: b.aiSummary || b.message.slice(0, 100),
                targetTab: activeTab,
              });
            }
          });
          (fRes.latestMessages || []).forEach((m) => {
            if (m.senderUid === currentUid) return;
            const id = `CHAT:${m.messageId}`;
            if (!seenIdsRef.current.has(id)) {
              seenIdsRef.current.add(id);
              incoming.push({
                id,
                kind: 'CHAT',
                title: `Pesan baru dari ${m.senderName}`,
                body: m.text.slice(0, 90),
                targetTab: 'jbg_chat',
              });
            }
          });
          (fRes.openRecounts || []).forEach((r) => {
            const id = `REC:${r.recountId}`;
            if (!seenIdsRef.current.has(id)) {
              seenIdsRef.current.add(id);
              incoming.push({
                id,
                kind: 'RECOUNT',
                title: `Tiket Recount ${r.sku}`,
                body: r.reason || 'Perlu dicek ulang tim!',
                targetTab: userRole === 'ic' || userRole === 'qa' ? 'counting' : 'ta_audit',
              });
            }
          });
          (fRes.flaggedCountings || []).forEach((f) => {
            const id = `FLAG:${f.countingId}`;
            if (!seenIdsRef.current.has(id)) {
              seenIdsRef.current.add(id);
              incoming.push({
                id,
                kind: 'ALERT',
                title: `Alert Anomali ${f.sku}`,
                body: `Cek input dari ${f.countedByName || 'petugas'}`,
                targetTab: userRole === 'ic' || userRole === 'qa' ? 'counting' : 'ta_audit',
              });
            }
          });

          if (!initialFeedDoneRef.current) {
            initialFeedDoneRef.current = true;
          } else if (incoming.length > 0) {
            if (!notifMuted) playNotificationChime();
            setToasts((prev) => [...incoming.slice(0, 3), ...prev].slice(0, 4));
          }
        }
      } catch {
        // non-blocking
      }
    };

    pollFeedAndPresence();
    const timer = setInterval(pollFeedAndPresence, 10000);
    return () => clearInterval(timer);
  }, [hubCode, currentUid, userRole, notifMuted]);

  // Poll Hub Shared Music every 5s
  useEffect(() => {
    const pollMusic = async () => {
      try {
        const res = await apiFetch<{ music: HubMusicStateRecord | null; serverNowMs?: number }>(
          `/api/dcc/music?hubCode=${encodeURIComponent(hubCode || 'JBG')}`
        );
        if (res?.music) {
          setMusicState(res.music);
          hubMusicEngine.applyRemoteState(res.music, res.serverNowMs);
        }
      } catch {
        // ignore
      }
    };
    pollMusic();
    const timer = setInterval(pollMusic, 5000);
    return () => clearInterval(timer);
  }, [hubCode]);

  const toggleNotifMute = () => {
    const next = !notifMuted;
    setNotifMuted(next);
    try {
      localStorage.setItem('dcc_notif_muted', next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleBroadcastFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBrdFileName(file.name);
    if (file.type.startsWith('text/') || /\.(txt|md|json|csv|log)$/i.test(file.name)) {
      const textReader = new FileReader();
      textReader.onload = (ev) => {
        const content = String(ev.target?.result || '').slice(0, 3500);
        if (content && !brdPrompt.trim()) {
          setBrdPrompt(content);
        }
      };
      textReader.readAsText(file);
    }
    const dataReader = new FileReader();
    dataReader.onload = (ev) => {
      const result = String(ev.target?.result || '');
      if (result.length <= 900_000) {
        setBrdFileDataUrl(result);
      }
    };
    dataReader.readAsDataURL(file);
  };

  const handleSubmitBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBrdError(null);
    if (!brdTitle.trim() || !brdMessage.trim()) {
      setBrdError('Judul dan keterangan kendala/update wajib diisi.');
      return;
    }
    setBrdSubmitting(true);
    try {
      const res = await apiFetch<{ broadcast: SystemBroadcastRecord }>('/api/dcc/broadcasts', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          category: brdCategory,
          title: brdTitle.trim(),
          message: brdMessage.trim(),
          severity: brdSeverity,
          attachmentName: brdFileName || undefined,
          attachmentDataUrl: brdFileDataUrl || undefined,
          promptCommand: brdPrompt.trim() || undefined,
          summarizeWithAi: brdUseAiSummary,
          isPinned: brdSeverity === 'CRITICAL',
        }),
      });
      setBroadcasts((prev) => [res.broadcast, ...prev]);
      setIsBroadcastModalOpen(false);
      setBrdTitle('');
      setBrdMessage('');
      setBrdPrompt('');
      setBrdFileName('');
      setBrdFileDataUrl('');
      setToasts((prev) => [
        {
          id: `BRD-SELF:${res.broadcast.broadcastId}`,
          kind: 'BROADCAST',
          title: `Terkirim: ${res.broadcast.title}`,
          body: res.broadcast.aiSummary || res.broadcast.message,
          targetTab: activeTab,
        },
        ...prev,
      ]);
    } catch (err: any) {
      setBrdError(err.message || 'Gagal mengirim broadcast.');
    } finally {
      setBrdSubmitting(false);
    }
  };

  if (barHidden) {
    return (
      <button
        type="button"
        onClick={() => setBarHidden(false)}
        className="fixed bottom-3 right-3 z-40 bg-slate-900 text-white p-2.5 rounded-full shadow-2xl border border-slate-700 flex items-center gap-1.5 text-xs font-bold hover:bg-slate-800 cursor-pointer"
        title="Tampilkan Menu &amp; Status Bawah"
      >
        <Eye className="w-4 h-4 text-emerald-400" />
        <span className="hidden sm:inline">Status Hub</span>
      </button>
    );
  }

  return (
    <>
      <div className="fixed bottom-20 lg:bottom-4 right-3 sm:right-5 z-40 flex flex-col items-end gap-2 max-w-[330px] w-auto pointer-events-none">
        {/* Floating Notifications Stack (Auto-dismissing) */}
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto w-72 sm:w-80 bg-slate-900/95 backdrop-blur-md text-white border border-slate-700 rounded-2xl p-3 shadow-2xl flex items-start gap-2.5 animate-in fade-in slide-in-from-right-4"
          >
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                t.kind === 'CHAT'
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : t.kind === 'RECOUNT'
                  ? 'bg-amber-500/20 text-amber-400'
                  : t.kind === 'BROADCAST'
                  ? 'bg-indigo-500/20 text-indigo-400'
                  : 'bg-rose-500/20 text-rose-400'
              }`}
            >
              {t.kind === 'CHAT' ? (
                <MessageSquare className="w-4 h-4" />
              ) : t.kind === 'RECOUNT' ? (
                <ClipboardCheck className="w-4 h-4" />
              ) : t.kind === 'BROADCAST' ? (
                <Megaphone className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <div className="font-bold truncate">{t.title}</div>
              <div className="text-slate-300 text-[11px] line-clamp-2 mt-0.5">{t.body}</div>
              <button
                type="button"
                onClick={() => {
                  onNavigateTab(t.targetTab);
                  setToasts((prev) => prev.filter((item) => item.id !== t.id));
                }}
                className="mt-1.5 text-[11px] font-bold text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                Buka Sekarang &rarr;
              </button>
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        {/* Expandable Tim Online & Broadcasts Drawer */}
        {drawerOpen && (
          <div className="pointer-events-auto w-72 sm:w-80 bg-slate-900/95 backdrop-blur-md text-white border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                <span>Tim Online ({onlineUsers.length}) &amp; Info</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setIsBroadcastModalOpen(true);
                  }}
                  className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] cursor-pointer"
                >
                  + Kendala / Info
                </button>
                <button type="button" onClick={() => setDrawerOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {broadcasts.length > 0 && (
              <div className="px-3.5 py-2 bg-slate-800/70 border-b border-slate-800 space-y-1.5 max-h-36 overflow-y-auto">
                <div className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                  <Megaphone className="w-3 h-3" />
                  <span>Info Kendala &amp; Update Web Terbaru</span>
                </div>
                {broadcasts.slice(0, 3).map((b) => (
                  <div key={b.broadcastId} className="text-[11px] bg-slate-900/80 rounded-lg p-2 border border-slate-700/70">
                    <div className="font-bold text-white flex items-center justify-between gap-1">
                      <span className="truncate">{b.title}</span>
                      <span className="text-[9px] px-1 py-0.5 rounded bg-slate-800 text-sky-300 shrink-0">{b.category}</span>
                    </div>
                    <div className="text-slate-300 text-[10px] line-clamp-2 mt-0.5">
                      {b.aiSummary || b.message}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="max-h-52 overflow-y-auto divide-y divide-slate-800/80">
              {onlineUsers.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">Belum ada tim lain kebaca online.</div>
              ) : (
                onlineUsers.map((u) => {
                  const roleLabel =
                    OFFICIAL_ROLES[u.role as OfficialRole]?.shortLabel || u.role.toUpperCase();
                  return (
                    <div key={u.uid} className="px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                          <span className="truncate">{u.fullName}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {roleLabel} · Buka: <strong className="text-sky-300">{u.activeTabLabel}</strong>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                        {u.hubCode}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Compact Action Strip: Mini Music + Broadcast + Bell Mute + Online Users + Hide Bar */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          {musicState?.isPlaying && (
            <div className="flex items-center gap-1.5 bg-slate-900/95 backdrop-blur-md text-white border border-emerald-500/40 rounded-full px-3 py-1.5 shadow-lg text-xs">
              <Music className="w-3.5 h-3.5 text-emerald-400 animate-pulse shrink-0" />
              <button
                type="button"
                onClick={() => onNavigateTab('jbg_chat')}
                className="font-bold max-w-[110px] truncate hover:text-emerald-300 cursor-pointer"
                title={`DJ: ${musicState.updatedByName || 'Tim Hub'}`}
              >
                {musicState.trackTitle}
              </button>
              {autoplayBlocked ? (
                <button
                  type="button"
                  onClick={() => hubMusicEngine.unlockAndResume()}
                  className="px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-bold text-[10px] cursor-pointer"
                >
                  Aktifin Suara
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => hubMusicEngine.setLocalMuted(!musicMuted)}
                  className="p-1 text-slate-300 hover:text-white cursor-pointer"
                  title={musicMuted ? 'Unmute Musik' : 'Mute Musik di HP Gua'}
                >
                  {musicMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsBroadcastModalOpen(true)}
            className="p-2.5 bg-slate-900/95 backdrop-blur-md text-white border border-slate-700 rounded-full shadow-lg hover:bg-slate-800 cursor-pointer"
            title="Lapor Kendala / Broadcast Update Web"
          >
            <Megaphone className="w-4 h-4 text-sky-400" />
          </button>

          <button
            type="button"
            onClick={toggleNotifMute}
            className="p-2.5 bg-slate-900/95 backdrop-blur-md text-white border border-slate-700 rounded-full shadow-lg hover:bg-slate-800 cursor-pointer"
            title={notifMuted ? 'Nyalain Suara Notif' : 'Bisuin Suara Notif'}
          >
            {notifMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Bell className="w-4 h-4 text-amber-400" />}
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="px-3 py-2 bg-slate-900/95 backdrop-blur-md text-white border border-slate-700 rounded-full shadow-lg hover:bg-slate-800 flex items-center gap-1.5 text-xs font-bold cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <Users className="w-3.5 h-3.5 text-sky-400" />
            <span>Online ({onlineUsers.length})</span>
            {drawerOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setBarHidden(true)}
            className="p-2.5 bg-slate-900/95 backdrop-blur-md text-slate-300 hover:text-white border border-slate-700 rounded-full shadow-lg cursor-pointer"
            title="Sembunyikan Menu Bawah"
          >
            <EyeOff className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Kendala / Update Web Broadcast Modal */}
      {isBroadcastModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200 my-auto text-slate-900">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-sky-400" />
                <div>
                  <div className="text-sm font-bold">Notifikasi Kendala / Update Web (Semua User)</div>
                  <div className="text-[11px] text-slate-400">
                    Kirim laporan kendala atau rilis update web via prompt &amp; file lampiran
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBroadcastModalOpen(false)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitBroadcast} className="p-5 space-y-3.5 text-xs">
              {brdError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {brdError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kategori</label>
                  <select
                    value={brdCategory}
                    onChange={(e) => setBrdCategory(e.target.value as any)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  >
                    <option value="KENDALA">Laporan Kendala Lapangan</option>
                    {canReleaseWebUpdate && <option value="UPDATE_WEB">Update / Pembaruan Web</option>}
                    {canReleaseWebUpdate && <option value="PENGUMUMAN">Pengumuman Operasional</option>}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tingkat Prioritas</label>
                  <select
                    value={brdSeverity}
                    onChange={(e) => setBrdSeverity(e.target.value as any)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  >
                    <option value="INFO">INFO</option>
                    <option value="WARNING">WARNING</option>
                    <option value="CRITICAL">CRITICAL (Darurat)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Judul Informasi *</label>
                <input
                  type="text"
                  required
                  value={brdTitle}
                  onChange={(e) => setBrdTitle(e.target.value)}
                  placeholder="Misal: Kendala Barcode Chiller / Update Fitur Mode Inbound"
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Pesan / Detail untuk Semua Tim *</label>
                <textarea
                  rows={3}
                  required
                  value={brdMessage}
                  onChange={(e) => setBrdMessage(e.target.value)}
                  placeholder="Tulis detail kendala atau pembaruan yang langsung muncul sebagai notifikasi..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Prompt Pembaruan / Catatan Teknis (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={brdPrompt}
                  onChange={(e) => setBrdPrompt(e.target.value)}
                  placeholder="Masukkan prompt catatan pembaruan atau detail log..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="min-h-[38px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{brdFileName ? `File: ${brdFileName}` : 'Lampirkan File (.txt/.md/Foto)'}</span>
                  <input
                    type="file"
                    accept=".txt,.md,.json,.csv,image/*"
                    onChange={handleBroadcastFileChange}
                    className="hidden"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 font-semibold text-indigo-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={brdUseAiSummary}
                    onChange={(e) => setBrdUseAiSummary(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Ringkas dengan AI</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={brdSubmitting}
                className="w-full min-h-[44px] py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{brdSubmitting ? 'Mengirim ke Semua Tim...' : 'Kirim Notifikasi ke Semua User'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
