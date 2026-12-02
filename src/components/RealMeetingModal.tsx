import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Monitor,
  PhoneOff,
  Users,
  MessageSquare,
  Sparkles,
  Settings,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Share2,
  RefreshCw,
  Camera
} from 'lucide-react';
import { UserProfile } from '../types';

interface RealMeetingModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: any;
  userProfile: UserProfile | null;
  hubCode: string;
  hubName: string;
}

interface MeetingMessage {
  id: string;
  senderName: string;
  senderRole: string;
  text: string;
  time: string;
}

export const RealMeetingModal: React.FC<RealMeetingModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  userProfile,
  hubCode,
  hubName,
}) => {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const screenShareVideoRef = useRef<HTMLVideoElement>(null);
  const audioCanvasRef = useRef<HTMLCanvasElement>(null);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'video' | 'chat'>('video');

  // In-meeting Chat State
  const [messages, setMessages] = useState<MeetingMessage[]>([
    {
      id: 'm1',
      senderName: 'Ihsan Maulana (Leader)',
      senderRole: 'Team Leader',
      text: 'Selamat pagi tim Hub JBG, kita mulai koordinasi rekonsiliasi SLoc & MSLTC shift pagi.',
      time: '08:45',
    },
    {
      id: 'm2',
      senderName: 'Auditor TA Regional',
      senderRole: 'Technical Audit',
      text: 'Pastikan seluruh SKU yang Unmatch SLoc wajib dilampirkan photo evidence sebelum diapprove.',
      time: '08:47',
    },
  ]);
  const [chatInput, setChatInput] = useState('');

  // 1. Initialize Real Camera & Mic Stream
  const startRealMedia = async () => {
    setMediaError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      setLocalStream(stream);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      // Initialize real Web Audio analyser for live waveform
      setupAudioVisualizer(stream);
    } catch (err: any) {
      console.warn('Real camera/mic error:', err);
      setMediaError(
        'Kamera/Mikrofon belum diizinkan atau sedang digunakan aplikasi lain. Anda tetap dapat mengikuti meeting dengan audio interaktif.'
      );
    }
  };

  // 2. Setup Audio Visualizer Canvas
  const setupAudioVisualizer = (stream: MediaStream) => {
    try {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const analyser = audioContext.createAnalyser();
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);
      analyser.fftSize = 64;

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const draw = () => {
        if (!audioCanvasRef.current) return;
        requestAnimationFrame(draw);

        analyser.getByteFrequencyData(dataArray);
        const canvas = audioCanvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const barWidth = (canvas.width / bufferLength) * 1.5;
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
          const barHeight = (dataArray[i] / 255) * canvas.height;
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(x, canvas.height - barHeight, barWidth - 1, barHeight);
          x += barWidth;
        }
      };

      draw();
    } catch (e) {
      console.warn('Visualizer setup error:', e);
    }
  };

  // Toggle Video
  const handleToggleVideo = () => {
    if (localStream) {
      localStream.getVideoTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
      setIsVideoEnabled(!isVideoEnabled);
    }
  };

  // Toggle Audio
  const handleToggleAudio = () => {
    if (localStream) {
      localStream.getAudioTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
      setIsAudioEnabled(!isAudioEnabled);
    }
  };

  // Screen Share (Real DisplayMedia)
  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      if (screenStream) {
        screenStream.getTracks().forEach((t) => t.stop());
        setScreenStream(null);
      }
      setIsScreenSharing(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
        });
        setScreenStream(stream);
        setIsScreenSharing(true);
        if (screenShareVideoRef.current) {
          screenShareVideoRef.current.srcObject = stream;
        }

        stream.getVideoTracks()[0].onended = () => {
          setIsScreenSharing(false);
          setScreenStream(null);
        };
      } catch (err) {
        console.warn('Screen share canceled:', err);
      }
    }
  };

  // Auto-start media when modal opens
  useEffect(() => {
    if (isOpen) {
      startRealMedia();
    } else {
      // Clean up stream tracks when closed
      if (localStream) {
        localStream.getTracks().forEach((t) => t.stop());
        setLocalStream(null);
      }
      if (screenStream) {
        screenStream.getTracks().forEach((t) => t.stop());
        setScreenStream(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const newMsg: MeetingMessage = {
      id: `m-${Date.now()}`,
      senderName: userProfile?.fullName || currentUser?.displayName || 'Petugas Hub',
      senderRole: userProfile?.role || 'Staff Hub',
      text: chatInput.trim(),
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, newMsg]);
    setChatInput('');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 rounded-3xl max-w-6xl w-full shadow-2xl border border-slate-800 text-slate-100 overflow-hidden my-auto max-h-[95vh] flex flex-col">
        {/* Top Meeting Header */}
        <div className="bg-slate-950 p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 flex items-center justify-center">
              <Video className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base sm:text-lg text-white">
                  Hub Room &bull; [{hubCode}] {hubName}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Meeting
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Ruang koordinasi video call operasional real-time kamera &amp; mikrofon dark store.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors border border-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Media Alert Notice if Permission Prompt */}
        {mediaError && (
          <div className="bg-amber-950/50 border-b border-amber-800/60 p-3 px-6 flex items-center justify-between text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{mediaError}</span>
            </div>
            <button
              onClick={startRealMedia}
              className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg font-semibold flex items-center gap-1 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Hubungkan Ulang</span>
            </button>
          </div>
        )}

        {/* Main Grid View */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 overflow-hidden min-h-[420px]">
          {/* Video Feeds (3 cols on Desktop) */}
          <div className="lg:col-span-3 p-4 bg-slate-950 flex flex-col justify-between gap-4 overflow-y-auto">
            {/* Screen Share View (if active) */}
            {isScreenSharing && (
              <div className="w-full bg-slate-900 rounded-2xl overflow-hidden border border-indigo-500/40 relative aspect-video shadow-lg">
                <video
                  ref={screenShareVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
                <div className="absolute top-3 left-3 bg-indigo-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1.5 shadow">
                  <Monitor className="w-3 h-3" />
                  <span>Presentasi Layar Aktif</span>
                </div>
              </div>
            )}

            {/* Video Feeds Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
              {/* 1. Local User Video Feed (REAL WEBCAM) */}
              <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden relative flex items-center justify-center aspect-video group shadow-md">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover mirror-mode ${!isVideoEnabled ? 'hidden' : ''}`}
                />

                {!isVideoEnabled && (
                  <div className="flex flex-col items-center justify-center p-6 text-center">
                    <div className="w-16 h-16 rounded-full bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 font-bold text-xl mb-2">
                      {userProfile?.fullName?.slice(0, 2) || 'YOU'}
                    </div>
                    <span className="font-semibold text-white text-xs">Kamera Dinonaktifkan</span>
                  </div>
                )}

                {/* Local Participant Badge & Audio Visualizer */}
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none">
                  <span className="bg-slate-950/80 backdrop-blur border border-slate-700/80 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Anda ({userProfile?.fullName || 'Petugas Hub'})</span>
                  </span>

                  {/* Audio Live Waveform */}
                  <div className="bg-slate-950/80 backdrop-blur px-2 py-1 rounded-lg border border-slate-700/80 flex items-center gap-1.5">
                    <canvas ref={audioCanvasRef} width={40} height={14} className="rounded" />
                    {!isAudioEnabled && <MicOff className="w-3 h-3 text-rose-400" />}
                  </div>
                </div>
              </div>

              {/* 2. Team Leader Feed (Ihsan Maulana) */}
              <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden relative flex flex-col items-center justify-center aspect-video shadow-md p-4">
                <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-black text-xl mb-2 shadow-lg ring-4 ring-blue-500/20">
                  IM
                </div>
                <span className="font-bold text-white text-xs">Ihsan Maulana</span>
                <span className="text-[10px] text-blue-400 font-semibold">Team Leader Hub JBG</span>

                <div className="absolute bottom-3 left-3">
                  <span className="bg-slate-950/80 border border-slate-700 text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                    <Mic className="w-3 h-3 text-emerald-400 animate-pulse" />
                    Leader Host
                  </span>
                </div>
              </div>

              {/* 3. QA & IC Participant */}
              <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden relative flex flex-col items-center justify-center aspect-video shadow-md p-4">
                <div className="w-14 h-14 rounded-full bg-teal-600/30 border border-teal-500/40 flex items-center justify-center text-teal-300 font-black text-lg mb-2">
                  QA
                </div>
                <span className="font-bold text-white text-xs">Petugas QA &amp; IC</span>
                <span className="text-[10px] text-teal-400 font-semibold">SLoc &amp; Quality Inspector</span>

                <div className="absolute bottom-3 left-3">
                  <span className="bg-slate-950/80 border border-slate-700 text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-teal-400" />
                    QA Verified
                  </span>
                </div>
              </div>

              {/* 4. Technical Audit Regional Auditor */}
              <div className="bg-slate-900 rounded-2xl border border-slate-800 overflow-hidden relative flex flex-col items-center justify-center aspect-video shadow-md p-4">
                <div className="w-14 h-14 rounded-full bg-purple-600/30 border border-purple-500/40 flex items-center justify-center text-purple-300 font-black text-lg mb-2">
                  TA
                </div>
                <span className="font-bold text-white text-xs">Auditor TA Regional</span>
                <span className="text-[10px] text-purple-400 font-semibold">DCC MSLTC Compliance</span>

                <div className="absolute bottom-3 left-3">
                  <span className="bg-slate-950/80 border border-slate-700 text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-purple-400" />
                    Auditor Online
                  </span>
                </div>
              </div>
            </div>

            {/* In-Meeting Controls Bar */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3 flex items-center justify-center gap-3">
              {/* Mic Toggle */}
              <button
                type="button"
                onClick={handleToggleAudio}
                className={`p-3 rounded-xl transition-all ${
                  isAudioEnabled
                    ? 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                    : 'bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30'
                }`}
                title={isAudioEnabled ? 'Matikan Mikrofon' : 'Nyalakan Mikrofon'}
              >
                {isAudioEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              </button>

              {/* Video Camera Toggle */}
              <button
                type="button"
                onClick={handleToggleVideo}
                className={`p-3 rounded-xl transition-all ${
                  isVideoEnabled
                    ? 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                    : 'bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30'
                }`}
                title={isVideoEnabled ? 'Matikan Kamera' : 'Nyalakan Kamera'}
              >
                {isVideoEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
              </button>

              {/* Screen Share Toggle */}
              <button
                type="button"
                onClick={handleToggleScreenShare}
                className={`p-3 rounded-xl transition-all ${
                  isScreenSharing
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/30'
                    : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                }`}
                title={isScreenSharing ? 'Hentikan Berbagi Layar' : 'Berbagi Layar / Tab Spreadsheet'}
              >
                <Monitor className="w-5 h-5" />
              </button>

              {/* Leave Meeting Button */}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-3 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl transition-all flex items-center gap-2 shadow-lg shadow-rose-600/30"
              >
                <PhoneOff className="w-4 h-4" />
                <span className="hidden sm:inline">Tinggalkan Ruang</span>
              </button>
            </div>
          </div>

          {/* Right Sidebar: In-meeting Chat & Agenda */}
          <div className="bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col justify-between h-full">
            {/* Header Tabs */}
            <div className="p-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-indigo-400" />
                <span>Pesan Rapat Hub</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono">4 Online</span>
            </div>

            {/* Chat Messages */}
            <div className="p-3 flex-1 overflow-y-auto space-y-3 max-h-[360px]">
              {messages.map((m) => (
                <div key={m.id} className="bg-slate-950 p-2.5 rounded-xl border border-slate-800/80 text-xs">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-white text-[11px] truncate max-w-[140px]">
                      {m.senderName}
                    </span>
                    <span className="text-[10px] text-slate-500">{m.time}</span>
                  </div>
                  <p className="text-slate-300 text-xs leading-relaxed">{m.text}</p>
                </div>
              ))}
            </div>

            {/* Chat Input */}
            <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-800 bg-slate-950">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Kirim pesan rapat..."
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all"
                >
                  Kirim
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
