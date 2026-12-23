import { loadState, saveState } from './platform';

export interface CreateAudioOptions {
  bgmVolume?: number;
  sfxVolume?: number;
  muted?: boolean;
  muteStorageKey?: string;
  defaultSfxMinGapMs?: number;
  now?: () => number;
  createContext?: () => AudioContext;
}

export interface PlayBgmOptions {
  loop?: boolean;
  volume?: number;
  fadeMs?: number;
}

export interface PlaySfxOptions {
  volume?: number;
  rate?: number;
  jitter?: number;
  minGapMs?: number;
}

export interface LoadAudioResult {
  loaded: string[];
  failed: string[];
}

export interface AudioManager {
  readonly context: AudioContext | null;
  readonly bgmGain: GainNode | null;
  readonly sfxGain: GainNode | null;
  unlock(): Promise<void>;
  load(tracks: Record<string, string>): Promise<LoadAudioResult>;
  playBgm(keyOrUrl: string, opts?: PlayBgmOptions): void;
  stopBgm(fadeMs?: number): void;
  playSfx(keyOrUrl: string, opts?: PlaySfxOptions): void;
  setMuted(next: boolean): void;
  toggleMute(): boolean;
  isMuted(): boolean;
  setBgmVolume(volume: number): void;
  setSfxVolume(volume: number): void;
  dispose(): void;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

async function readSavedMute(key: string): Promise<boolean | null> {
  const val = await loadState<boolean | null>(key, null);
  return typeof val === 'boolean' ? val : null;
}

function writeSavedMute(key: string, muted: boolean): void {
  void saveState(key, muted);
}

export function createAudio(options: CreateAudioOptions = {}): AudioManager {
  let bgmVolume = clamp01(options.bgmVolume ?? 0.5);
  let sfxVolume = clamp01(options.sfxVolume ?? 0.8);
  let muted = Boolean(options.muted ?? false);
  const muteStorageKey = options.muteStorageKey;
  const defaultSfxMinGapMs = Math.max(0, options.defaultSfxMinGapMs ?? 40);
  const now = options.now ?? (() => performance.now());

  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let bgmGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let disposed = false;
  let muteExplicitlySet = false;

  const rawBytes = new Map<string, ArrayBuffer>();
  const decoded = new Map<string, AudioBuffer>();
  const pendingLoads = new Map<string, Promise<void>>();
  const registeredKeys = new Set<string>();
  const pendingDecodes = new Map<string, Promise<AudioBuffer | null>>();
  const lastSfxAt = new Map<string, number>();

  let currentBgm: { key: string; source: AudioBufferSourceNode; gain: GainNode } | null = null;
  let pendingBgm: { key: string; opts: PlayBgmOptions } | null = null;
  let loadingBgmKey: string | null = null;
  let bgmGeneration = 0;

  if (muteStorageKey) {
    void readSavedMute(muteStorageKey).then((saved) => {
      if (!disposed && !muteExplicitlySet && saved !== null) {
        muted = saved;
        syncGains();
      }
    });
  }

  function syncGains(): void {
    if (masterGain) masterGain.gain.value = muted ? 0 : 1;
    if (bgmGain) bgmGain.gain.value = bgmVolume;
    if (sfxGain) sfxGain.gain.value = sfxVolume;
  }

  function ensureContext(): AudioContext | null {
    if (disposed) return null;
    if (ctx) return ctx;
    const ctor =
      options.createContext ??
      (() => {
        const AudioCtx =
          globalThis.AudioContext ??
          (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) throw new Error('AudioContext unavailable');
        return new AudioCtx();
      });
    try {
      ctx = ctor();
      masterGain = ctx.createGain();
      bgmGain = ctx.createGain();
      sfxGain = ctx.createGain();
      bgmGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(ctx.destination);
      syncGains();
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  async function fetchBytes(url: string): Promise<ArrayBuffer | null> {
    try {
      const res = await fetch(String(url));
      if (!res.ok) return null;
      return await res.arrayBuffer();
    } catch {
      return null;
    }
  }

  async function resolveBuffer(keyOrUrl: string): Promise<AudioBuffer | null> {
    if (disposed) return null;
    const cached = decoded.get(keyOrUrl);
    if (cached) return cached;
    const inflight = pendingDecodes.get(keyOrUrl);
    if (inflight) return inflight;

    const task = (async () => {
      try {
        const pendingLoad = pendingLoads.get(keyOrUrl);
        if (pendingLoad) {
          await pendingLoad;
          if (disposed) return null;
          const afterLoad = decoded.get(keyOrUrl);
          if (afterLoad) return afterLoad;
        }
        const audioCtx = ensureContext();
        if (!audioCtx) return null;
        let bytes = rawBytes.get(keyOrUrl);
        if (!bytes) {
          if (registeredKeys.has(keyOrUrl)) return null;
          const fetched = await fetchBytes(keyOrUrl);
          if (!fetched || disposed) return null;
          bytes = fetched;
        }
        const buf = await audioCtx.decodeAudioData(bytes.slice(0));
        if (disposed) return null;
        rawBytes.delete(keyOrUrl);
        decoded.set(keyOrUrl, buf);
        return buf;
      } catch {
        rawBytes.delete(keyOrUrl);
        return null;
      } finally {
        pendingDecodes.delete(keyOrUrl);
      }
    })();

    pendingDecodes.set(keyOrUrl, task);
    return task;
  }

  function stopBgm(fadeMs = 0): void {
    bgmGeneration++;
    pendingBgm = null;
    loadingBgmKey = null;
    if (!currentBgm) return;
    const active = currentBgm;
    currentBgm = null;
    try {
      if (fadeMs > 0 && ctx && active.gain.gain.linearRampToValueAtTime) {
        const t = ctx.currentTime;
        active.gain.gain.cancelScheduledValues?.(t);
        active.gain.gain.setValueAtTime?.(active.gain.gain.value, t);
        active.gain.gain.linearRampToValueAtTime(0, t + fadeMs / 1000);
        active.source.stop(t + fadeMs / 1000);
      } else {
        active.source.stop();
      }
    } catch {
      // Ignore already-stopped source
    }
  }

  function startBgmNow(key: string, opts: PlayBgmOptions, gen: number): void {
    loadingBgmKey = key;
    void resolveBuffer(key).then((buffer) => {
      if (gen === bgmGeneration && loadingBgmKey === key) {
        loadingBgmKey = null;
      }
      if (disposed || gen !== bgmGeneration || !buffer || !ctx || !bgmGain) return;
      if (ctx.state === 'suspended') {
        pendingBgm = { key, opts };
        return;
      }
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const targetVol = clamp01(opts.volume ?? 1);
      source.buffer = buffer;
      source.loop = opts.loop ?? true;
      source.connect(gain);
      gain.connect(bgmGain);
      const fadeMs = Math.max(0, opts.fadeMs ?? 0);
      if (fadeMs > 0 && gain.gain.linearRampToValueAtTime) {
        const t = ctx.currentTime;
        gain.gain.setValueAtTime?.(0, t);
        gain.gain.linearRampToValueAtTime(targetVol, t + fadeMs / 1000);
      } else {
        gain.gain.value = targetVol;
      }
      source.onended = () => {
        if (currentBgm?.source === source) {
          currentBgm = null;
        }
      };
      source.start();
      currentBgm = { key, source, gain };
    });
  }

  function playBgm(keyOrUrl: string, opts: PlayBgmOptions = {}): void {
    if (disposed) return;
    if (currentBgm?.key === keyOrUrl || loadingBgmKey === keyOrUrl) return;
    stopBgm(opts.fadeMs ?? 0);
    const gen = ++bgmGeneration;
    const audioCtx = ensureContext();
    if (!audioCtx || audioCtx.state === 'suspended') {
      pendingBgm = { key: keyOrUrl, opts };
      return;
    }
    startBgmNow(keyOrUrl, opts, gen);
  }

  const abort = new AbortController();

  async function unlock(): Promise<void> {
    if (disposed) return;
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') {
      try {
        await audioCtx.resume();
      } catch {
        return;
      }
    }
    if (audioCtx.state === 'running') {
      abort.abort();
      if (pendingBgm && !disposed) {
        const { key, opts } = pendingBgm;
        pendingBgm = null;
        startBgmNow(key, opts, bgmGeneration);
      }
    }
  }

  const win = globalThis.window;
  if (win?.addEventListener) {
    const onGesture = () => {
      void unlock();
    };
    win.addEventListener('pointerdown', onGesture, { signal: abort.signal });
    win.addEventListener('keydown', onGesture, { signal: abort.signal });
  }

  return {
    get context() {
      return ctx;
    },
    get bgmGain() {
      return bgmGain;
    },
    get sfxGain() {
      return sfxGain;
    },
    unlock,
    async load(tracks: Record<string, string>): Promise<LoadAudioResult> {
      if (disposed) return { loaded: [], failed: Object.keys(tracks) };
      const loaded: string[] = [];
      const failed: string[] = [];
      await Promise.all(
        Object.entries(tracks).map(([key, url]) => {
          registeredKeys.add(key);
          const task = (async () => {
            const bytes = await fetchBytes(url);
            if (!bytes || disposed) {
              failed.push(key);
              return;
            }
            if (ctx) {
              try {
                const buf = await ctx.decodeAudioData(bytes.slice(0));
                if (disposed) {
                  failed.push(key);
                  return;
                }
                decoded.set(key, buf);
                loaded.push(key);
                return;
              } catch {
                failed.push(key);
                return;
              }
            }
            rawBytes.set(key, bytes);
            loaded.push(key);
          })();
          const tracked = task.finally(() => {
            if (pendingLoads.get(key) === tracked) {
              pendingLoads.delete(key);
            }
          });
          pendingLoads.set(key, tracked);
          return tracked;
        }),
      );
      return { loaded, failed };
    },
    playBgm,
    stopBgm,
    playSfx(keyOrUrl: string, opts: PlaySfxOptions = {}): void {
      if (disposed || muted) return;
      const audioCtx = ensureContext();
      if (!audioCtx || audioCtx.state === 'suspended' || !sfxGain) return;
      const minGap = opts.minGapMs ?? defaultSfxMinGapMs;
      const t = now();
      const prev = lastSfxAt.get(keyOrUrl);
      if (minGap > 0 && prev !== undefined && t - prev < minGap) return;
      lastSfxAt.set(keyOrUrl, t);
      void resolveBuffer(keyOrUrl).then((buffer) => {
        if (disposed || muted || !buffer || !ctx || !sfxGain) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        source.buffer = buffer;
        const baseRate = opts.rate ?? 1;
        const jitter = opts.jitter ?? 0;
        if (source.playbackRate) {
          source.playbackRate.value =
            jitter > 0 ? Math.max(0.25, baseRate + (Math.random() * 2 - 1) * jitter) : baseRate;
        }
        gain.gain.value = clamp01(opts.volume ?? 1);
        source.connect(gain);
        gain.connect(sfxGain);
        source.start();
      });
    },
    setMuted(next: boolean): void {
      muteExplicitlySet = true;
      muted = Boolean(next);
      syncGains();
      if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
    },
    toggleMute(): boolean {
      muteExplicitlySet = true;
      muted = !muted;
      syncGains();
      if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
      return muted;
    },
    isMuted: () => muted,
    setBgmVolume(volume: number): void {
      bgmVolume = clamp01(volume);
      syncGains();
    },
    setSfxVolume(volume: number): void {
      sfxVolume = clamp01(volume);
      syncGains();
    },
    dispose(): void {
      disposed = true;
      stopBgm();
      abort.abort();
      const toClose = ctx;
      ctx = null;
      masterGain = null;
      bgmGain = null;
      sfxGain = null;
      void toClose?.close?.().catch(() => undefined);
    },
  };
}
