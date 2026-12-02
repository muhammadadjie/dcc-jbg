import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  MessageSquare,
  Video,
  Mic,
  MicOff,
  VideoOff,
  Share2,
  PhoneOff,
  Send,
  Image as ImageIcon,
  Users,
  Paperclip,
  CheckCheck,
  Radio,
  Sparkles,
  Camera,
  Monitor
} from 'lucide-react';
import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { HubChatMessage, UserProfile, RoleType } from '../types';

interface HubChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: any;
  userProfile: UserProfile | null;
  hubCode: string;
  hubName: string;
}

export const HubChatModal: React.FC<HubChatModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  userProfile,
  hubCode,
  hubName,
}) => {
  if (!isOpen) return null;

  const [activeTab, setActiveTab] = useState<'chat' | 'meeting'>('chat');
  const [messages, setMessages] = useState<HubChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Meeting Hub Simulator States
  const [isMeetingActive, setIsMeetingActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOn, setIsVideoOn] = useState(true);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const [meetingDuration, setMeetingDuration] = useState(0);

  // Listen to Firestore Chat Messages
  useEffect(() => {
    const chatColl = collection(db, 'dcc_chats');
    const unsubscribe = onSnapshot(chatColl, (snapshot) => {
      const msgs: HubChatMessage[] = [];
      snapshot.forEach((d) => {
        msgs.push({ id: d.id, ...(d.data() as any) });
      });
      msgs.sort((a, b) => {
        const timeA = a.createdAt?.seconds || 0;
        const timeB = b.createdAt?.seconds || 0;
        return timeA - timeB;
      });
      setMessages(msgs);
    });

    return () => unsubscribe();
  }, [hubCode]);

  // Scroll to bottom on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeTab]);

  // Meeting Timer Effect
  useEffect(() => {
    let timer: NodeJS.Timeout | undefined;
    if (isMeetingActive) {
      timer = setInterval(() => {
        setMeetingDuration((prev) => prev + 1);
      }, 1000);
    } else {
      setMeetingDuration(0);
    }
    return () => clearInterval(timer);
  }, [isMeetingActive]);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() && !attachmentUrl) return;

    setIsSending(true);
    const textToSend = inputText.trim();
    const photoToSend = attachmentUrl;
    setInputText('');
    setAttachmentUrl('');

    try {
      const newChatRef = doc(collection(db, 'dcc_chats'));
      await setDoc(newChatRef, {
        senderUid: currentUser?.uid || 'guest',
        senderName: userProfile?.fullName || currentUser?.displayName || 'Petugas Hub',
        senderEmail: currentUser?.email || 'hub@astro.com',
        senderRole: userProfile?.role || 'stockkeeper',
        senderPhoto: currentUser?.photoURL || '',
        text: textToSend,
        attachmentUrl: photoToSend || '',
        attachmentType: photoToSend ? 'image' : 'none',
        createdAt: serverTimestamp(),
        timestampStr: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      });
    } catch (e: any) {
      console.error('Failed to send message:', e);
    } finally {
      setIsSending(false);
    }
  };

  const handleSendQuickChip = (text: string) => {
    setInputText(text);
  };

  // Mock participants for Meeting Hub
  const participants = [
    { name: userProfile?.fullName || 'Anda (Petugas Hub)', role: userProfile?.role || 'Stockkeeper', isYou: true, speaking: true },
    { name: 'Rian Pratama (Leader)', role: 'leader', isYou: false, speaking: false },
    { name: 'Dewi Kartika (QA & IC)', role: 'qa_ic', isYou: false, speaking: false },
    { name: 'Bayu Seno (TA Auditor)', role: 'ta', isYou: false, speaking: false },
  ];

  return (
    <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 overflow-hidden">
      <div className="bg-slate-900 border border-slate-800 text-white w-full max-w-3xl rounded-3xl shadow-2xl flex flex-col h-[90vh] max-h-[800px] overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-850">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-md">
              {activeTab === 'chat' ? (
                <MessageSquare className="w-5 h-5 text-white" />
              ) : (
                <Video className="w-5 h-5 text-white" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold">
                  {activeTab === 'chat' ? 'Hub Realtime Chat' : 'Meeting Hub Video Briefing'}
                </h2>
                <span className="text-[10px] uppercase font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded-full">
                  [{hubCode}]
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">{hubName} &bull; Koordinasi Lapangan</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Tabs switcher */}
            <div className="bg-slate-800 p-1 rounded-xl flex items-center gap-1 border border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'chat'
                    ? 'bg-blue-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Pesan Hub</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('meeting')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'meeting'
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Meeting Hub</span>
              </button>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-400 hover:text-white transition-colors ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* TAB 1: REALTIME CHAT */}
        {activeTab === 'chat' && (
          <div className="flex-1 flex flex-col min-h-0 bg-slate-900/50">
            {/* Quick Chips */}
            <div className="p-2 sm:px-4 bg-slate-850 border-b border-slate-800 flex items-center gap-2 overflow-x-auto no-scrollbar text-xs">
              <span className="text-[10px] text-slate-400 font-semibold uppercase flex-shrink-0">Pesan Cepat:</span>
              <button
                type="button"
                onClick={() => handleSendQuickChip('🚨 Ada temuan Unmatch SLOC, mohon konfirmasi TA!')}
                className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 whitespace-nowrap text-[11px]"
              >
                🚨 Unmatch SLOC
              </button>
              <button
                type="button"
                onClick={() => handleSendQuickChip('✅ Counting batch ini sudah selesai pas sesuai sistem.')}
                className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 whitespace-nowrap text-[11px]"
              >
                ✅ Batch Clear
              </button>
              <button
                type="button"
                onClick={() => handleSendQuickChip('📸 Evidence fisik sudah saya upload ke sistem.')}
                className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 whitespace-nowrap text-[11px]"
              >
                📸 Evidence Ready
              </button>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 p-4 overflow-y-auto space-y-3">
              {messages.length === 0 ? (
                <div className="text-center py-16 text-slate-500 space-y-2">
                  <MessageSquare className="w-10 h-10 mx-auto opacity-30 text-blue-400" />
                  <p className="text-sm font-semibold">Belum ada percakapan di Hub ini</p>
                  <p className="text-xs">Kirim pesan pertama untuk koordinasi counting &amp; audit fisik.</p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderUid === currentUser?.uid;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-400">
                        <span className="font-bold text-slate-300">{msg.senderName}</span>
                        <span className="text-[9px] uppercase px-1.5 py-0.2 rounded bg-slate-800 font-mono text-blue-400">
                          {msg.senderRole}
                        </span>
                        <span>&bull;</span>
                        <span>{msg.timestampStr}</span>
                      </div>

                      <div
                        className={`max-w-[85%] sm:max-w-[70%] rounded-2xl p-3 text-xs sm:text-sm ${
                          isMine
                            ? 'bg-blue-600 text-white rounded-br-none shadow-md shadow-blue-600/20'
                            : 'bg-slate-800 text-slate-100 rounded-bl-none border border-slate-700'
                        }`}
                      >
                        {msg.attachmentUrl && (
                          <div className="mb-2 rounded-xl overflow-hidden border border-white/20">
                            <img
                              src={msg.attachmentUrl}
                              alt="Attachment"
                              className="w-full max-h-56 object-cover"
                            />
                          </div>
                        )}
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <form onSubmit={handleSendMessage} className="p-3 bg-slate-850 border-t border-slate-800 space-y-2">
              {attachmentUrl && (
                <div className="relative inline-block">
                  <img
                    src={attachmentUrl}
                    alt="Preview"
                    className="w-16 h-16 object-cover rounded-xl border border-blue-500 shadow-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setAttachmentUrl('')}
                    className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full p-0.5 text-xs shadow"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <label className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 cursor-pointer transition-colors">
                  <Camera className="w-4 h-4" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      if (!e.target.files || !e.target.files[0]) return;
                      const r = new FileReader();
                      r.onload = (ev) => setAttachmentUrl(ev.target?.result as string);
                      r.readAsDataURL(e.target.files[0]);
                    }}
                  />
                </label>

                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Ketik pesan untuk tim Hub JBG..."
                  className="flex-1 px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />

                <button
                  type="submit"
                  disabled={isSending || (!inputText.trim() && !attachmentUrl)}
                  className="p-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-xl shadow transition-all cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: MEETING HUB SIMULATOR */}
        {activeTab === 'meeting' && (
          <div className="flex-1 flex flex-col p-4 bg-slate-950 overflow-hidden">
            {!isMeetingActive ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center space-y-4 max-w-md mx-auto">
                <div className="w-20 h-20 rounded-3xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shadow-xl shadow-indigo-600/20">
                  <Video className="w-10 h-10" />
                </div>

                <div>
                  <h3 className="text-xl font-bold text-white">Daily Briefing &amp; TA Room</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Ruang panggilan video/audio langsung untuk koordinasi tim Stockkeeper, Leader, QA &amp; IC, serta Technical Audit Hub {hubCode}.
                  </p>
                </div>

                <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 text-left w-full space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Ruang Rapat:</span>
                    <strong className="text-white">Hub {hubCode} Technical Alignment</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Peserta Terdaftar:</span>
                    <strong className="text-indigo-400">4 Staff Operasional</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Fitur Aktif:</span>
                    <span className="text-emerald-400">Audio, Video, Screen Share</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsMeetingActive(true)}
                  className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm rounded-2xl shadow-lg shadow-indigo-500/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  <span>Mulai / Gabung Panggilan Hub</span>
                </button>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-between space-y-3">
                {/* Meeting Top Info Bar */}
                <div className="flex items-center justify-between bg-slate-900/90 px-4 py-2 rounded-2xl border border-slate-800">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                    <span>Live Meeting Hub {hubCode}</span>
                    <span className="text-slate-400 font-mono text-[11px]">({formatTimer(meetingDuration)})</span>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-slate-300">
                    <Users className="w-3.5 h-3.5 text-indigo-400" />
                    <span>4 Peserta Terhubung</span>
                  </div>
                </div>

                {/* Video Grid Tiles */}
                <div className="flex-1 grid grid-cols-2 gap-3 min-h-0">
                  {participants.map((p, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-900 rounded-2xl border border-slate-800 relative overflow-hidden flex flex-col items-center justify-center p-3 shadow-md group"
                    >
                      {p.isYou && isVideoOn ? (
                        <div className="w-full h-full bg-gradient-to-tr from-slate-800 to-indigo-950 flex flex-col items-center justify-center text-center p-2">
                          <div className="w-16 h-16 rounded-full bg-indigo-600/30 border border-indigo-400/50 flex items-center justify-center text-indigo-300 font-bold mb-2">
                            <Camera className="w-8 h-8 text-indigo-300 animate-pulse" />
                          </div>
                          <span className="text-xs text-slate-300">Kamera Aktif</span>
                        </div>
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-lg font-black text-white">
                          {p.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      {/* Participant Tag */}
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between bg-slate-950/80 backdrop-blur px-2.5 py-1 rounded-xl text-[11px] text-white">
                        <span className="truncate font-semibold">{p.name}</span>
                        {p.isYou && isMuted && <MicOff className="w-3 h-3 text-rose-400 ml-1" />}
                      </div>

                      {/* Active Speaking Indicator */}
                      {p.speaking && (
                        <div className="absolute top-2 right-2 bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                          <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                          <span>Bicara</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Controls Bar */}
                <div className="bg-slate-900/90 border border-slate-800 p-3 rounded-2xl flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsMuted((prev) => !prev)}
                    className={`p-3 rounded-xl transition-all cursor-pointer ${
                      isMuted ? 'bg-rose-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                    title={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsVideoOn((prev) => !prev)}
                    className={`p-3 rounded-xl transition-all cursor-pointer ${
                      !isVideoOn ? 'bg-rose-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                    title={isVideoOn ? 'Matikan Kamera' : 'Nyalakan Kamera'}
                  >
                    {!isVideoOn ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsSharingScreen((prev) => !prev)}
                    className={`p-3 rounded-xl transition-all cursor-pointer ${
                      isSharingScreen ? 'bg-blue-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                    title="Bagikan Layar DCC"
                  >
                    <Monitor className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsMeetingActive(false)}
                    className="py-3 px-5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm rounded-xl shadow-lg shadow-rose-600/30 transition-all flex items-center gap-2 cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" />
                    <span>Akhiri Panggilan</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
