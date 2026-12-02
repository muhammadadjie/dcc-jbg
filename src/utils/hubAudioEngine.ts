import { HubMusicStateRecord } from '../types';

export interface SynthRadioPreset {
  id: string;
  title: string;
  bpm: number;
  vibe: string;
  scaleFreqs: number[];
}

export const SYNTH_RADIO_PRESETS: SynthRadioPreset[] = [
  {
    id: 'lofi_chill',
    title: 'Lo-Fi Gudang Santai',
    bpm: 78,
    vibe: 'Warm Rhodes & Chill Beat',
    scaleFreqs: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
  },
  {
    id: 'focus_pulse',
    title: 'Focus Counting Beat',
    bpm: 98,
    vibe: 'Steady Opname Groove',
    scaleFreqs: [220.0, 261.63, 329.63, 392.0, 440.0, 587.33],
  },
  {
    id: 'warehouse_grooves',
    title: 'Hub JBG Upbeat Shift',
    bpm: 112,
    vibe: 'Energetic Warehouse Funk',
    scaleFreqs: [246.94, 293.66, 369.99, 440.0, 493.88, 587.33],
  },
  {
    id: 'night_shift_pad',
    title: 'Night Audit Ambient',
    bpm: 66,
    vibe: 'Soft Deep Pad',
    scaleFreqs: [196.0, 246.94, 293.66, 349.23, 392.0, 493.88],
  },
];

export type ParsedMusicSource =
  | { sourceType: 'SYNTH_RADIO'; normalizedUrl: string; youtubeId?: undefined }
  | { sourceType: 'YOUTUBE'; normalizedUrl: string; youtubeId: string }
  | { sourceType: 'MP4_VIDEO'; normalizedUrl: string; youtubeId?: undefined }
  | { sourceType: 'STREAM_URL'; normalizedUrl: string; youtubeId?: undefined };

export function extractYoutubeId(rawUrl: string): string | null {
  const input = (rawUrl || '').trim();
  if (!input) return null;
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => ['shorts', 'live', 'embed', 'v'].includes(p));
      if (markerIdx !== -1 && parts[markerIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function parseMusicSourceUrl(rawUrl?: string | null): ParsedMusicSource {
  const clean = (rawUrl || '').trim();
  if (!clean) {
    return { sourceType: 'SYNTH_RADIO', normalizedUrl: '' };
  }
  const ytId = extractYoutubeId(clean);
  if (ytId) {
    return {
      sourceType: 'YOUTUBE',
      youtubeId: ytId,
      normalizedUrl: `https://www.youtube.com/watch?v=${ytId}`,
    };
  }
  try {
    const u = new URL(clean);
    const pathLower = u.pathname.toLowerCase();
    if (pathLower.endsWith('.mp4') || pathLower.endsWith('.webm') || pathLower.endsWith('.mov')) {
      return { sourceType: 'MP4_VIDEO', normalizedUrl: u.toString() };
    }
    return { sourceType: 'STREAM_URL', normalizedUrl: u.toString() };
  } catch {
    return { sourceType: 'STREAM_URL', normalizedUrl: clean };
  }
}

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctx();
  }
  return sharedCtx;
}

/**
 * Play clean two-tone chime when new chat / alert / broadcast arrives
 */
export function playNotificationChime(): void {
  try {
    const muted = typeof localStorage !== 'undefined' && localStorage.getItem('dcc_notif_muted') === '1';
    if (muted) return;

    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const notes = [880, 1174.66]; // A5 -> D6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.3);
    });
  } catch {
    // ignore audio errors when browser blocks autoplay
  }
}

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<any> | null = null;
function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevReady) prevReady();
      resolve(window.YT);
    };
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => reject(new Error('Gagal memuat YouTube IFrame API'));
      document.head.appendChild(tag);
    } else {
      const checkTimer = window.setInterval(() => {
        if (window.YT && window.YT.Player) {
          window.clearInterval(checkTimer);
          resolve(window.YT);
        }
      }, 150);
    }
  });
  return ytApiPromise;
}

class HubMusicEngine {
  private audioEl: HTMLAudioElement | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private mediaStageEl: HTMLDivElement | null = null;
  private ytHostEl: HTMLDivElement | null = null;
  private ytPlayer: any = null;
  private ytReady = false;
  private activeYoutubeId: string | null = null;
  private previewMountEl: HTMLElement | null = null;

  private synthTimer: number | null = null;
  private stepCounter = 0;
  private masterGain: GainNode | null = null;
  private currentState: HubMusicStateRecord | null = null;
  private volume = 0.4;
  private localMuted = false;
  private autoplayBlocked = false;
  private listeners = new Set<() => void>();
  private pointerUnlockAttached = false;

  constructor() {
    if (typeof localStorage !== 'undefined') {
      const savedVol = Number(localStorage.getItem('dcc_music_volume'));
      if (!Number.isNaN(savedVol) && savedVol >= 0 && savedVol <= 1) {
        this.volume = savedVol;
      }
      this.localMuted = localStorage.getItem('dcc_music_muted') === '1';
    }
    this.attachFirstGestureUnlock();
  }

  private attachFirstGestureUnlock() {
    if (typeof window === 'undefined' || this.pointerUnlockAttached) return;
    this.pointerUnlockAttached = true;
    const onGesture = () => {
      if (this.autoplayBlocked && this.currentState?.isPlaying && !this.localMuted) {
        this.unlockAndResume();
      }
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  getVolume(): number {
    return this.volume;
  }

  isLocalMuted(): boolean {
    return this.localMuted;
  }

  isAutoplayBlocked(): boolean {
    return this.autoplayBlocked;
  }

  getCurrentState(): HubMusicStateRecord | null {
    return this.currentState;
  }

  /**
   * Allows JbgChatView (or any panel) to attach/detach a visible video preview container
   * without interrupting active YouTube / MP4 playback across route switches.
   */
  attachPreviewContainer(container: HTMLElement | null) {
    this.previewMountEl = container;
    this.syncStageLocation();
  }

  private ensureMediaStage(): HTMLDivElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.mediaStageEl) {
      const stage = document.createElement('div');
      stage.id = 'hub-sync-media-stage';
      stage.style.width = '100%';
      stage.style.height = '100%';
      this.mediaStageEl = stage;
    }
    this.syncStageLocation();
    return this.mediaStageEl;
  }

  private syncStageLocation() {
    if (typeof document === 'undefined' || !this.mediaStageEl) return;
    if (this.previewMountEl && document.body.contains(this.previewMountEl)) {
      if (this.mediaStageEl.parentElement !== this.previewMountEl) {
        this.mediaStageEl.style.position = 'relative';
        this.mediaStageEl.style.left = '0';
        this.mediaStageEl.style.top = '0';
        this.mediaStageEl.style.opacity = '1';
        this.mediaStageEl.style.pointerEvents = 'auto';
        this.mediaStageEl.style.width = '100%';
        this.mediaStageEl.style.height = '100%';
        this.previewMountEl.appendChild(this.mediaStageEl);
      }
    } else {
      // Keep mounted offscreen at tiny dimensions so background audio continues uninterrupted
      if (this.mediaStageEl.parentElement !== document.body) {
        document.body.appendChild(this.mediaStageEl);
      }
      this.mediaStageEl.style.position = 'fixed';
      this.mediaStageEl.style.left = '-9999px';
      this.mediaStageEl.style.top = '-9999px';
      this.mediaStageEl.style.width = '240px';
      this.mediaStageEl.style.height = '135px';
      this.mediaStageEl.style.opacity = '0.01';
      this.mediaStageEl.style.pointerEvents = 'none';
    }
  }

  setVolume(nextVol: number) {
    this.volume = Math.max(0, Math.min(1, nextVol));
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('dcc_music_volume', String(this.volume));
    }
    if (this.audioEl) {
      this.audioEl.volume = this.localMuted ? 0 : this.volume;
    }
    if (this.videoEl) {
      this.videoEl.volume = this.localMuted ? 0 : this.volume;
      this.videoEl.muted = this.localMuted;
    }
    if (this.ytPlayer && this.ytReady) {
      try {
        if (this.localMuted) {
          this.ytPlayer.mute();
        } else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(Math.round(this.volume * 100));
        }
      } catch {
        // ignore player state error
      }
    }
    if (this.masterGain && sharedCtx) {
      this.masterGain.gain.setTargetAtTime(this.localMuted ? 0 : this.volume * 0.35, sharedCtx.currentTime, 0.05);
    }
    this.emit();
  }

  setLocalMuted(muted: boolean) {
    this.localMuted = muted;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('dcc_music_muted', muted ? '1' : '0');
    }
    this.setVolume(this.volume);
    if (!muted && this.currentState?.isPlaying) {
      this.unlockAndResume();
    } else if (muted) {
      this.stopNonDestructive();
    }
  }

  async unlockAndResume(): Promise<void> {
    this.autoplayBlocked = false;
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (this.ytPlayer && this.ytReady) {
      try {
        this.ytPlayer.unMute();
        this.ytPlayer.setVolume(Math.round(this.volume * 100));
        this.ytPlayer.playVideo();
      } catch {
        // ignore
      }
    }
    if (this.currentState) {
      this.applyRemoteState(this.currentState, Date.now());
    }
    this.emit();
  }

  private stopSynth() {
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  private stopAudioEl() {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  }

  private stopVideoEl() {
    if (this.videoEl) {
      if (!this.videoEl.paused) this.videoEl.pause();
      this.videoEl.style.display = 'none';
    }
  }

  private stopYoutube() {
    if (this.ytPlayer && this.ytReady) {
      try {
        this.ytPlayer.pauseVideo();
      } catch {
        // ignore
      }
    }
    if (this.ytHostEl) {
      this.ytHostEl.style.display = 'none';
    }
  }

  private stopNonDestructive() {
    this.stopSynth();
    this.stopAudioEl();
    this.stopVideoEl();
    this.stopYoutube();
    this.emit();
  }

  stop() {
    this.stopNonDestructive();
  }

  applyRemoteState(state: HubMusicStateRecord, serverNowMs?: number) {
    const prevKey = this.currentState
      ? `${this.currentState.isPlaying}:${this.currentState.sourceType}:${this.currentState.presetId}:${this.currentState.trackUrl}:${this.currentState.startedAtEpochMs}`
      : '';
    const nextKey = `${state.isPlaying}:${state.sourceType}:${state.presetId}:${state.trackUrl}:${state.startedAtEpochMs}`;
    this.currentState = state;

    if (!state.isPlaying || this.localMuted) {
      this.stopNonDestructive();
      return;
    }

    const nowMs = serverNowMs || Date.now();
    const startedMs = Number(state.startedAtEpochMs) || nowMs;
    const elapsedSec = Math.max(0, (state.positionSec || 0) + (nowMs - startedMs) / 1000);

    // 1) YOUTUBE MODE
    const ytId = state.sourceType === 'YOUTUBE' ? extractYoutubeId(state.trackUrl) : null;
    if (state.sourceType === 'YOUTUBE' && ytId) {
      this.stopSynth();
      this.stopAudioEl();
      this.stopVideoEl();
      this.syncYoutubePlayer(ytId, elapsedSec, prevKey !== nextKey);
      return;
    }

    // 2) MP4 VIDEO MODE
    if (state.sourceType === 'MP4_VIDEO' && state.trackUrl) {
      this.stopSynth();
      this.stopAudioEl();
      this.stopYoutube();
      this.syncMp4Player(state.trackUrl, elapsedSec, prevKey !== nextKey);
      return;
    }

    // 3) MP3 / STREAM URL MODE
    if (state.sourceType === 'STREAM_URL' && state.trackUrl) {
      this.stopSynth();
      this.stopVideoEl();
      this.stopYoutube();
      if (!this.audioEl) {
        this.audioEl = new Audio();
        this.audioEl.loop = true;
        this.audioEl.crossOrigin = 'anonymous';
      }
      if (this.audioEl.src !== state.trackUrl) {
        this.audioEl.src = state.trackUrl;
      }
      this.audioEl.volume = this.volume;
      if (this.audioEl.readyState >= 1 && Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 5) {
        const targetPos = elapsedSec % this.audioEl.duration;
        if (Math.abs(this.audioEl.currentTime - targetPos) > 2.5) {
          this.audioEl.currentTime = targetPos;
        }
      }
      if (this.audioEl.paused || prevKey !== nextKey) {
        this.audioEl
          .play()
          .then(() => {
            if (this.autoplayBlocked) {
              this.autoplayBlocked = false;
              this.emit();
            }
          })
          .catch(() => {
            this.autoplayBlocked = true;
            this.emit();
          });
      }
      this.emit();
      return;
    }

    // 4) SYNTH_RADIO MODE
    this.stopAudioEl();
    this.stopVideoEl();
    this.stopYoutube();
    const preset =
      SYNTH_RADIO_PRESETS.find((p) => p.id === state.presetId) || SYNTH_RADIO_PRESETS[0];

    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        this.autoplayBlocked = true;
        this.emit();
      });
    }
    if (ctx.state === 'suspended') {
      this.autoplayBlocked = true;
      this.emit();
      return;
    }
    this.autoplayBlocked = false;

    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.connect(ctx.destination);
    }
    this.masterGain.gain.setTargetAtTime(this.volume * 0.35, ctx.currentTime, 0.05);

    const stepIntervalMs = Math.round((60 / preset.bpm / 2) * 1000);
    this.stepCounter = Math.floor((elapsedSec * 1000) / stepIntervalMs);

    if (prevKey !== nextKey || this.synthTimer === null) {
      this.stopSynth();
      this.playSynthStep(preset);
      this.synthTimer = window.setInterval(() => {
        if (!this.currentState?.isPlaying || this.localMuted) return;
        this.stepCounter += 1;
        this.playSynthStep(preset);
      }, stepIntervalMs);
    }
    this.emit();
  }

  private async syncYoutubePlayer(youtubeId: string, elapsedSec: number, changed: boolean) {
    const stage = this.ensureMediaStage();
    if (!stage) return;

    if (!this.ytHostEl) {
      const host = document.createElement('div');
      host.style.width = '100%';
      host.style.height = '100%';
      const mount = document.createElement('div');
      mount.id = 'hub-yt-player-el';
      host.appendChild(mount);
      stage.appendChild(host);
      this.ytHostEl = host;
    }
    this.ytHostEl.style.display = 'block';

    try {
      const YT = await loadYouTubeIframeApi();
      if (!this.ytPlayer) {
        this.activeYoutubeId = youtubeId;
        this.ytReady = false;
        this.ytPlayer = new YT.Player('hub-yt-player-el', {
          width: '100%',
          height: '100%',
          videoId: youtubeId,
          playerVars: {
            autoplay: 1,
            controls: 1,
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            start: Math.floor(elapsedSec),
          },
          events: {
            onReady: (ev: any) => {
              this.ytReady = true;
              try {
                if (this.localMuted) ev.target.mute();
                else {
                  ev.target.unMute();
                  ev.target.setVolume(Math.round(this.volume * 100));
                }
                if (this.currentState?.isPlaying && !this.localMuted) {
                  ev.target.seekTo(elapsedSec, true);
                  ev.target.playVideo();
                }
              } catch {
                this.autoplayBlocked = true;
              }
              this.emit();
            },
            onStateChange: (ev: any) => {
              // 1 = PLAYING, 0 = ENDED
              if (ev.data === 1) {
                this.autoplayBlocked = false;
                this.emit();
              } else if (ev.data === 0 && this.currentState?.isPlaying) {
                // Loop video cleanly across all users
                ev.target.seekTo(0, true);
                ev.target.playVideo();
              }
            },
            onError: () => {
              this.autoplayBlocked = true;
              this.emit();
            },
          },
        });
        return;
      }

      if (this.ytReady) {
        if (this.activeYoutubeId !== youtubeId) {
          this.activeYoutubeId = youtubeId;
          this.ytPlayer.loadVideoById({ videoId: youtubeId, startSeconds: Math.floor(elapsedSec) });
        } else if (changed || Math.abs((this.ytPlayer.getCurrentTime?.() || 0) - elapsedSec) > 3.5) {
          this.ytPlayer.seekTo(elapsedSec, true);
        }
        if (this.localMuted) {
          this.ytPlayer.mute();
        } else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(Math.round(this.volume * 100));
          this.ytPlayer.playVideo();
        }
      }
    } catch {
      this.autoplayBlocked = true;
      this.emit();
    }
  }

  private syncMp4Player(url: string, elapsedSec: number, changed: boolean) {
    const stage = this.ensureMediaStage();
    if (!stage) return;

    if (!this.videoEl) {
      const v = document.createElement('video');
      v.controls = true;
      v.playsInline = true;
      v.loop = true;
      v.style.width = '100%';
      v.style.height = '100%';
      v.style.objectFit = 'cover';
      v.style.borderRadius = '8px';
      v.style.background = '#090d16';
      stage.appendChild(v);
      this.videoEl = v;
    }
    this.videoEl.style.display = 'block';
    if (this.videoEl.src !== url) {
      this.videoEl.src = url;
    }
    this.videoEl.muted = this.localMuted;
    this.videoEl.volume = this.localMuted ? 0 : this.volume;

    if (this.videoEl.readyState >= 1 && Number.isFinite(this.videoEl.duration) && this.videoEl.duration > 3) {
      const targetPos = elapsedSec % this.videoEl.duration;
      if (Math.abs(this.videoEl.currentTime - targetPos) > 2.5) {
        this.videoEl.currentTime = targetPos;
      }
    }
    if (this.videoEl.paused || changed) {
      this.videoEl
        .play()
        .then(() => {
          if (this.autoplayBlocked) {
            this.autoplayBlocked = false;
            this.emit();
          }
        })
        .catch(() => {
          this.autoplayBlocked = true;
          this.emit();
        });
    }
    this.emit();
  }

  private playSynthStep(preset: SynthRadioPreset) {
    const ctx = getAudioContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const step = this.stepCounter % 16;

    if (step === 0 || step === 8) {
      const rootIdx = step === 0 ? 0 : 2;
      [rootIdx, (rootIdx + 2) % preset.scaleFreqs.length, (rootIdx + 4) % preset.scaleFreqs.length].forEach(
        (idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(preset.scaleFreqs[idx], now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.18, now + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
          osc.connect(gain);
          gain.connect(this.masterGain!);
          osc.start(now);
          osc.stop(now + 1.2);
        }
      );
    }

    if (step % 3 === 0 || step === 10 || step === 14) {
      const noteFreq = preset.scaleFreqs[(step * 3) % preset.scaleFreqs.length] * 2;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(noteFreq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.38);
    }

    if (step % 4 === 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.16);
    }
  }
}

export const hubMusicEngine = new HubMusicEngine();
