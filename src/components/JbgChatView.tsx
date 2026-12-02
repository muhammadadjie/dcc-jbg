import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  MessageSquare,
  Send,
  Search,
  Reply,
  Trash2,
  X,
  Image as ImageIcon,
  Users,
  Lock,
  RefreshCw,
  Music,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Radio,
  Link2,
} from 'lucide-react';
import {
  HubMusicStateRecord,
  JbgChatMessageRecord,
  OfficialRole,
  UserPresenceRecord,
  UserProfile,
} from '../types';
import { apiFetch } from '../utils/dccApi';
import {
  getJakartaTimestampString,
  normalizeRole,
  OFFICIAL_ROLES,
} from '../utils/rolePermissions';
import {
  hubMusicEngine,
  parseMusicSourceUrl,
  SYNTH_RADIO_PRESETS,
} from '../utils/hubAudioEngine';
import { formatWibTimestamp } from '../utils/appsheetSync';
import { triggerErrorHaptic } from '../utils/haptics';

interface JbgChatViewProps {
  hubCode: string;
  currentUid: string;
  userName: string;
  userRole: OfficialRole;
}

interface ChatRoomOption {
  roomId: string;
  roomType: 'group' | 'private';
  label: string;
  subtitle: string;
  recipientUid?: string;
}

export const JbgChatView: React.FC<JbgChatViewProps> = ({
  hubCode,
  currentUid,
  userName,
  userRole,
}) => {
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [activeRoom, setActiveRoom] = useState<ChatRoomOption>({
    roomId: `hub:${hubCode || 'JBG'}`,
    roomType: 'group',
    label: `HUB ${hubCode || 'JBG'} Global`,
    subtitle: 'Semua role operasional JBG',
  });
  const [messages, setMessages] = useState<JbgChatMessageRecord[]>([]);
  const [searchText, setSearchText] = useState('');
  const [draftText, setDraftText] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [replyTo, setReplyTo] = useState<JbgChatMessageRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [showSidebarMobile, setShowSidebarMobile] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live Presence & Shared Hub Music state
  const [onlinePresence, setOnlinePresence] = useState<UserPresenceRecord[]>([]);
  const [musicState, setMusicState] = useState<HubMusicStateRecord | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(SYNTH_RADIO_PRESETS[0].id);
  const [customStreamUrl, setCustomStreamUrl] = useState<string>('');
  const [customTrackTitle, setCustomTrackTitle] = useState<string>('');
  const [useCustomStream, setUseCustomStream] = useState<boolean>(false);
  const [musicBusy, setMusicBusy] = useState<boolean>(false);
  const [localVol, setLocalVol] = useState<number>(hubMusicEngine.getVolume());
  const [localMuted, setLocalMuted] = useState<boolean>(hubMusicEngine.isLocalMuted());
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(hubMusicEngine.isAutoplayBlocked());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const videoPreviewMountRef = useRef<HTMLDivElement>(null);

  const groupRooms: ChatRoomOption[] = useMemo(() => {
    const rooms: ChatRoomOption[] = [
      {
        roomId: `hub:${hubCode || 'JBG'}`,
        roomType: 'group',
        label: `HUB ${hubCode || 'JBG'} Global`,
        subtitle: 'Semua tim Hub ngumpul & koordinasi di sini',
      },
    ];
    if (userRole === 'super_admin' || userRole === 'ta_leader' || userRole === 'ta_mobile') {
      rooms.push({
        roomId: 'role:ta',
        roomType: 'group',
        label: 'Channel Tim TA',
        subtitle: 'TA Leader & Technical Audit Hub JBG',
      });
    }
    if (userRole === 'super_admin' || userRole === 'leader_hub' || userRole === 'ta_leader') {
      rooms.push({
        roomId: 'role:leader',
        roomType: 'group',
        label: 'Channel Leader HUB',
        subtitle: 'Leader HUB & TA Leader',
      });
    }
    if (userRole === 'super_admin' || userRole === 'ic' || userRole === 'leader_hub') {
      rooms.push({
        roomId: 'role:ic',
        roomType: 'group',
        label: 'Channel Tim IC (DRY)',
        subtitle: 'Inventory Control & Leader',
      });
    }
    if (userRole === 'super_admin' || userRole === 'qa' || userRole === 'leader_hub') {
      rooms.push({
        roomId: 'role:qa',
        roomType: 'group',
        label: 'Channel Tim QA (Perishable)',
        subtitle: 'Quality Assurance & Leader',
      });
    }
    return rooms;
  }, [hubCode, userRole]);

  useEffect(() => {
    apiFetch<{ users: UserProfile[] }>('/api/dcc/users')
      .then((res) => setDirectoryUsers((res.users || []).filter((u) => u.uid !== currentUid && u.isActive !== false)))
      .catch(() => {});
  }, [currentUid]);

  useEffect(() => {
    return hubMusicEngine.subscribe(() => {
      setLocalVol(hubMusicEngine.getVolume());
      setLocalMuted(hubMusicEngine.isLocalMuted());
      setAutoplayBlocked(hubMusicEngine.isAutoplayBlocked());
    });
  }, []);

  // Attach/detach persistent media preview stage when in JbgChatView
  useEffect(() => {
    const showVideoStage =
      Boolean(musicState?.isPlaying) &&
      (musicState?.sourceType === 'YOUTUBE' || musicState?.sourceType === 'MP4_VIDEO');
    if (showVideoStage && videoPreviewMountRef.current) {
      hubMusicEngine.attachPreviewContainer(videoPreviewMountRef.current);
    } else {
      hubMusicEngine.attachPreviewContainer(null);
    }
    return () => {
      hubMusicEngine.attachPreviewContainer(null);
    };
  }, [musicState?.isPlaying, musicState?.sourceType]);

  // Poll live presence & shared hub music state
  useEffect(() => {
    const hub = encodeURIComponent(hubCode || 'JBG');
    const fetchLiveSync = () => {
      apiFetch<{ users: UserPresenceRecord[] }>(`/api/dcc/presence?hubCode=${hub}`)
        .then((res) => setOnlinePresence(res.users || []))
        .catch(() => {});
      apiFetch<{ music: HubMusicStateRecord | null; serverNowMs?: number }>(`/api/dcc/music?hubCode=${hub}`)
        .then((res) => {
          if (res?.music) {
            setMusicState(res.music);
            if (res.music.presetId) setSelectedPresetId(res.music.presetId);
            if (res.music.sourceType !== 'SYNTH_RADIO' && res.music.trackUrl) {
              setCustomStreamUrl(res.music.trackUrl);
              setUseCustomStream(true);
            }
            hubMusicEngine.applyRemoteState(res.music, res.serverNowMs);
          }
        })
        .catch(() => {});
    };

    fetchLiveSync();
    const timer = setInterval(fetchLiveSync, 5000);
    return () => clearInterval(timer);
  }, [hubCode]);

  const presenceMap = useMemo(() => {
    const map = new Map<string, UserPresenceRecord>();
    onlinePresence.forEach((p) => map.set(p.uid, p));
    return map;
  }, [onlinePresence]);

  const detectedCustomSource = useMemo(() => parseMusicSourceUrl(customStreamUrl), [customStreamUrl]);

  const handleToggleSharedMusic = async (forcePlay?: boolean) => {
    setMusicBusy(true);
    setErrorMsg(null);
    try {
      await hubMusicEngine.unlockAndResume();
      const willPlay = forcePlay !== undefined ? forcePlay : !musicState?.isPlaying;
      const preset =
        SYNTH_RADIO_PRESETS.find((p) => p.id === selectedPresetId) || SYNTH_RADIO_PRESETS[0];
      const useUrl = useCustomStream && customStreamUrl.trim().startsWith('http');
      const parsed = useUrl ? parseMusicSourceUrl(customStreamUrl.trim()) : null;

      if (useCustomStream && willPlay && !useUrl) {
        setErrorMsg('Tempel link YouTube, MP4, atau MP3 yang valid (awalan https://).');
        triggerErrorHaptic();
        setMusicBusy(false);
        return;
      }

      const defaultTitle = parsed
        ? parsed.sourceType === 'YOUTUBE'
          ? `YouTube (${parsed.youtubeId})`
          : parsed.sourceType === 'MP4_VIDEO'
          ? 'Video MP4 Hub'
          : 'Audio Stream Hub'
        : preset.title;

      const res = await apiFetch<{ music: HubMusicStateRecord; serverNowMs?: number }>('/api/dcc/music', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          trackTitle: useUrl ? customTrackTitle.trim() || defaultTitle : preset.title,
          sourceType: parsed ? parsed.sourceType : 'SYNTH_RADIO',
          presetId: preset.id,
          trackUrl: parsed ? parsed.normalizedUrl : '',
          isPlaying: willPlay,
          positionSec: 0,
        }),
      });
      if (res?.music) {
        setMusicState(res.music);
        hubMusicEngine.applyRemoteState(res.music, res.serverNowMs);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal update musik bareng Hub.');
    } finally {
      setMusicBusy(false);
    }
  };

  const loadMessages = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({ roomId: activeRoom.roomId });
      if (searchText.trim()) qs.set('search', searchText.trim());
      const res = await apiFetch<{ messages: JbgChatMessageRecord[] }>(`/api/dcc/chat?${qs.toString()}`);
      setMessages(res.messages || []);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memuat pesan chat.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMessages();
    const timer = setInterval(() => {
      const qs = new URLSearchParams({ roomId: activeRoom.roomId });
      if (searchText.trim()) qs.set('search', searchText.trim());
      apiFetch<{ messages: JbgChatMessageRecord[] }>(`/api/dcc/chat?${qs.toString()}`)
        .then((res) => setMessages(res.messages || []))
        .catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, [activeRoom.roomId, searchText]);

  const buildDmRoomId = (uidA: string, uidB: string) => {
    const sorted = [uidA, uidB].sort();
    return `dm:${sorted[0]}__${sorted[1]}`;
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const max = 800;
        let { width, height } = img;
        if (width > max) {
          height = Math.round((height * max) / width);
          width = max;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          setAttachmentUrl(canvas.toDataURL('image/jpeg', 0.75));
        }
      };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim() && !attachmentUrl) return;
    setSending(true);
    setErrorMsg(null);
    try {
      await apiFetch('/api/dcc/chat', {
        method: 'POST',
        body: JSON.stringify({
          roomId: activeRoom.roomId,
          roomType: activeRoom.roomType,
          hubCode: hubCode || 'JBG',
          recipientUid: activeRoom.recipientUid,
          replyToId: replyTo?.messageId,
          replyPreview: replyTo ? `${replyTo.senderName}: ${replyTo.text.slice(0, 60)}` : undefined,
          text: draftText.trim() || '[Lampiran Gambar]',
          attachmentUrl: attachmentUrl || undefined,
        }),
      });
      setDraftText('');
      setAttachmentUrl('');
      setReplyTo(null);
      await loadMessages();
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: string) => {
    try {
      await apiFetch(`/api/dcc/chat/${messageId}`, { method: 'DELETE' });
      await loadMessages();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden text-slate-900 grid grid-cols-1 lg:grid-cols-12 min-h-[74vh] max-h-[82vh]">
      {/* Left Room & DM Directory Sidebar */}
      <aside
        className={`lg:col-span-4 bg-slate-900 text-slate-100 border-r border-slate-800 flex flex-col overflow-hidden ${
          showSidebarMobile ? 'block' : 'hidden lg:flex'
        }`}
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-base flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-emerald-400" />
              <span>JBG Chat &amp; Musik Bareng</span>
            </h2>
            <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
              <span>{userName} · {OFFICIAL_ROLES[userRole]?.shortLabel || userRole.toUpperCase()}</span>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                <Radio className="w-2.5 h-2.5 animate-pulse" />
                {onlinePresence.length} Online
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSidebarMobile(false)}
            className="lg:hidden p-2 rounded-lg bg-slate-800 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {/* Group Channels */}
          <div>
            <div className="px-2 text-[11px] font-bold text-slate-400 mb-1.5 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>Room Tim Hub</span>
            </div>
            <div className="space-y-1">
              {groupRooms.map((rm) => {
                const isActive = activeRoom.roomId === rm.roomId;
                return (
                  <button
                    key={rm.roomId}
                    type="button"
                    onClick={() => {
                      setActiveRoom(rm);
                      setShowSidebarMobile(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer ${
                      isActive ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-200'
                    }`}
                  >
                    <div className="font-bold text-xs">{rm.label}</div>
                    <div className={`text-[11px] truncate ${isActive ? 'text-blue-100' : 'text-slate-400'}`}>
                      {rm.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1-on-1 Direct Messages with Live Presence */}
          <div>
            <div className="px-2 text-[11px] font-bold text-slate-400 mb-1.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>Japri Tim (1-on-1)</span>
            </div>
            <div className="space-y-1">
              {directoryUsers.length === 0 ? (
                <div className="px-2 py-2 text-xs text-slate-500">Belum ada rekan tim aktif lain.</div>
              ) : (
                directoryUsers.map((u) => {
                  const dmId = buildDmRoomId(currentUid, u.uid);
                  const isActive = activeRoom.roomId === dmId;
                  const normalized = normalizeRole(u.role, u.email);
                  const roleLabel = OFFICIAL_ROLES[normalized]?.shortLabel || normalized.toUpperCase();
                  const live = presenceMap.get(u.uid);
                  return (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() => {
                        setActiveRoom({
                          roomId: dmId,
                          roomType: 'private',
                          label: u.fullName,
                          subtitle: `${roleLabel} · ${u.hubCode || 'JBG'}${live ? ` · Lagi buka ${live.activeTabLabel}` : ''}`,
                          recipientUid: u.uid,
                        });
                        setShowSidebarMobile(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl flex items-center gap-2.5 transition-colors cursor-pointer ${
                        isActive ? 'bg-emerald-600 text-white' : 'hover:bg-slate-800 text-slate-200'
                      }`}
                    >
                      <div className="relative w-9 h-9 rounded-full bg-slate-700 flex items-center justify-center text-xs font-bold shrink-0">
                        {(u.avatarUrl || u.photoUrl) ? (
                          <img
                            src={u.avatarUrl || u.photoUrl || ''}
                            alt={u.fullName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          u.fullName.slice(0, 2).toUpperCase()
                        )}
                        {live && (
                          <span
                            className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-slate-900"
                            title="Online sekarang"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-xs truncate flex items-center justify-between gap-1">
                          <span className="truncate">{u.fullName}</span>
                          {live && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                              Online
                            </span>
                          )}
                        </div>
                        <div className={`text-[11px] truncate ${isActive ? 'text-emerald-100' : 'text-slate-400'}`}>
                          {live
                            ? `Buka: ${live.activeTabLabel}`
                            : `${roleLabel}${u.username ? ` · @${u.username}` : ''}${u.bio ? ` · ${u.bio}` : ''}`}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Right Chat Thread */}
      <section className={`lg:col-span-8 flex flex-col bg-slate-50 overflow-hidden ${showSidebarMobile ? 'hidden lg:flex' : 'flex'}`}>
        {/* Top Chat Header */}
        <div className="bg-white border-b border-slate-200 p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowSidebarMobile(true)}
              className="lg:hidden px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
            >
              Rooms
            </button>
            <div>
              <h3 className="font-bold text-sm text-slate-900">{activeRoom.label}</h3>
              <div className="text-xs text-slate-500">{activeRoom.subtitle}</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Cari pesan..."
                className="pl-8 pr-2.5 py-1.5 bg-slate-100 border border-slate-200 rounded-xl text-xs w-36 sm:w-48"
              />
            </div>
            <button
              type="button"
              onClick={loadMessages}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              title="Refresh pesan"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Shared Hub Music Sync Bar (YouTube / MP4 / MP3 / Synth Radio) */}
        <div className="bg-slate-900 text-white px-3.5 sm:px-5 py-3 border-b border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${musicState?.isPlaying ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}>
                <Music className={`w-4 h-4 ${musicState?.isPlaying ? 'animate-pulse' : ''}`} />
              </div>
              <div className="min-w-0">
                <div className="font-bold flex flex-wrap items-center gap-1.5">
                  <span>Musik Hub Bareng</span>
                  {musicState?.isPlaying ? (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
                      LIVE ({musicState.sourceType}) · {musicState.trackTitle}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-normal">Siap Putar Sinkron</span>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {musicState?.updatedByName
                    ? `DJ: ${musicState.updatedByName} · Semua yang login di ${hubCode || 'JBG'} ikut denger`
                    : `Tempel link YouTube, MP4, MP3, atau pilih Radio Hub ${hubCode || 'JBG'}`}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={useCustomStream ? '__url__' : selectedPresetId}
                onChange={(e) => {
                  if (e.target.value === '__url__') {
                    setUseCustomStream(true);
                  } else {
                    setUseCustomStream(false);
                    setSelectedPresetId(e.target.value);
                  }
                }}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] text-white"
              >
                {SYNTH_RADIO_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    Radio: {p.title}
                  </option>
                ))}
                <option value="__url__">Link YouTube / MP4 / MP3</option>
              </select>

              <button
                type="button"
                disabled={musicBusy}
                onClick={() => handleToggleSharedMusic(true)}
                className="min-h-[34px] px-3 py-1 rounded-lg font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Putar Bareng</span>
              </button>

              {musicState?.isPlaying && (
                <button
                  type="button"
                  disabled={musicBusy}
                  onClick={() => handleToggleSharedMusic(false)}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </button>
              )}

              {autoplayBlocked && (
                <button
                  type="button"
                  onClick={() => hubMusicEngine.unlockAndResume()}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                >
                  Aktifin Suara
                </button>
              )}

              <button
                type="button"
                onClick={() => hubMusicEngine.setLocalMuted(!localMuted)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                title={localMuted ? 'Unmute di device ini' : 'Mute di device ini'}
              >
                {localMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={localVol}
                onChange={(e) => hubMusicEngine.setVolume(Number(e.target.value))}
                className="w-16 accent-emerald-400 cursor-pointer"
                title="Volume lokal"
              />
            </div>
          </div>

          {useCustomStream && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="relative flex-1 min-w-[200px]">
                <Link2 className="w-3.5 h-3.5 text-sky-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={customStreamUrl}
                  onChange={(e) => setCustomStreamUrl(e.target.value)}
                  placeholder="Tempel URL YouTube (youtube.com/watch?v=... / youtu.be/...), .mp4, atau .mp3..."
                  className="w-full min-h-[36px] pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] text-white"
                />
              </div>
              <input
                type="text"
                value={customTrackTitle}
                onChange={(e) => setCustomTrackTitle(e.target.value)}
                placeholder="Judul lagu (opsional)"
                className="w-40 min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] text-white"
              />
              {customStreamUrl.trim() && (
                <span className="px-2 py-1 rounded-md bg-sky-500/20 text-sky-300 font-mono text-[10px] font-bold">
                  Terdeteksi: {detectedCustomSource.sourceType}
                </span>
              )}
            </div>
          )}

          {musicState?.isPlaying &&
            (musicState.sourceType === 'YOUTUBE' || musicState.sourceType === 'MP4_VIDEO') && (
              <div className="pt-1">
                <div
                  ref={videoPreviewMountRef}
                  className="w-full max-w-sm aspect-video rounded-xl overflow-hidden border border-slate-700 bg-slate-950"
                />
                <div className="text-[10px] text-slate-400 mt-1">
                  Musik &amp; video sinkron tetap jalan di latar belakang walaupun kamu pindah menu lain.
                </div>
              </div>
            )}
        </div>

        {errorMsg && (
          <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 font-medium">
            {errorMsg}
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.length === 0 ? (
            <div className="text-center py-12 text-xs text-slate-500">
              Belum ada obrolan di {activeRoom.label}. Gas mulai koordinasi tim di bawah!
            </div>
          ) : (
            messages.map((m) => {
              const isMine = m.senderUid === currentUid;
              const canDelete = !m.isDeleted && (isMine || userRole === 'super_admin');
              return (
                <div
                  key={m.messageId}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 border text-xs shadow-2xs ${
                      m.isDeleted
                        ? 'bg-slate-100 border-slate-200 text-slate-400 italic'
                        : isMine
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-white text-slate-900 border-slate-200'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2 text-[11px] mb-1.5 ${
                        isMine && !m.isDeleted ? 'text-emerald-100' : 'text-slate-600'
                      }`}
                    >
                      {m.senderAvatar ? (
                        <img
                          src={m.senderAvatar}
                          alt={m.senderName}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full object-cover border border-white/40 shrink-0"
                        />
                      ) : (
                        <span
                          className={`w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                            isMine && !m.isDeleted ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-white'
                          }`}
                        >
                          {(m.senderName || 'MP').slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0 flex items-center flex-wrap gap-1.5">
                        <span className="font-bold">{m.senderName}</span>
                        {m.senderUsername && (
                          <span className="font-mono text-[10px] opacity-80">@{m.senderUsername}</span>
                        )}
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ${
                            isMine && !m.isDeleted
                              ? 'bg-emerald-700/80 text-emerald-50'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {OFFICIAL_ROLES[normalizeRole(m.senderRole)]?.shortLabel ||
                            String(m.senderRole).toUpperCase()}
                        </span>
                      </div>
                    </div>

                    {m.replyPreview && !m.isDeleted && (
                      <div
                        className={`text-[11px] px-2.5 py-1.5 rounded-lg mb-2 border ${
                          isMine
                            ? 'bg-emerald-700/60 border-emerald-500 text-emerald-50'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        Balas: {m.replyPreview}
                      </div>
                    )}

                    {m.attachmentUrl && !m.isDeleted && (
                      <img
                        src={m.attachmentUrl}
                        alt="Lampiran Chat"
                        className="rounded-xl max-h-56 object-contain mb-2 bg-slate-950/10"
                      />
                    )}

                    <p className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">{m.text}</p>

                    <div
                      className={`flex items-center justify-end gap-2 mt-1.5 text-[10px] font-mono tabular-nums ${
                        isMine && !m.isDeleted ? 'text-emerald-100' : 'text-slate-400'
                      }`}
                    >
                      <span>
                        {m.createdAt ? formatWibTimestamp(m.createdAt) : ''}
                      </span>
                      {!m.isDeleted && (
                        <button
                          type="button"
                          onClick={() => setReplyTo(m)}
                          className="hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Reply className="w-3 h-3" />
                          <span>Balas</span>
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(m.messageId)}
                          className="hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Reply / Attachment Preview Banner */}
        {(replyTo || attachmentUrl) && (
          <div className="bg-slate-100 border-t border-slate-200 px-4 py-2 flex items-center justify-between gap-3 text-xs">
            <div className="truncate text-slate-700">
              {replyTo && (
                <span>
                  Membalas <strong>{replyTo.senderName}</strong>: {replyTo.text}
                </span>
              )}
              {attachmentUrl && <span className="ml-2 font-bold text-blue-700">[Gambar siap dikirim]</span>}
            </div>
            <button
              type="button"
              onClick={() => {
                setReplyTo(null);
                setAttachmentUrl('');
              }}
              className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Composer */}
        <form onSubmit={handleSend} className="bg-white border-t border-slate-200 p-3 flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImagePick}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="Lampirkan Foto"
          >
            <ImageIcon className="w-5 h-5" />
          </button>
          <input
            type="text"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={`Kirim pesan ke ${activeRoom.label}...`}
            className="flex-1 px-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={sending || (!draftText.trim() && !attachmentUrl)}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </form>
      </section>
    </div>
  );
};
