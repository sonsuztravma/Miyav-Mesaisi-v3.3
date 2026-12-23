import { createAudio, type AudioManager } from './kit/audio';

const SFX_TRACKS: Record<string, string> = {
  bgm: 'assets/audio/bgm_cozy.mp3',
  meow_happy: 'assets/audio/meow_happy.wav',
  meow_angry: 'assets/audio/meow_angry.wav',
  purr: 'assets/audio/purr.wav',
  scoop: 'assets/audio/scoop.wav',
  food_pour: 'assets/audio/food_pour.wav',
  water_splash: 'assets/audio/water_splash.wav',
  warning: 'assets/audio/warning.wav',
  zoomie: 'assets/audio/zoomie.wav',
  crash: 'assets/audio/crash.wav',
  toy_squeak: 'assets/audio/toy_squeak.wav',
  door_chime: 'assets/audio/door_chime.wav',
  pickup: 'assets/audio/pickup.wav',
  ui_click: 'assets/audio/ui_click.wav',
};

export class GameAudio {
  private mgr: AudioManager;
  private loaded = false;
  private bgmStarted = false;

  constructor() {
    this.mgr = createAudio({
      bgmVolume: 0.36,
      sfxVolume: 0.72,
      muteStorageKey: 'miyav_mesaisi_muted',
      defaultSfxMinGapMs: 90,
    });
  }

  async init(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      await this.mgr.load(SFX_TRACKS);
    } catch {
      // Non-fatal if audio decode fails in headless environments
    }
  }

  unlockAndStartBgm(): void {
    this.mgr.unlock();
    if (!this.bgmStarted) {
      this.bgmStarted = true;
      this.mgr.playBgm('bgm', { loop: true, volume: 0.36, fadeMs: 600 });
    }
  }

  toggleMute(): boolean {
    const muted = this.mgr.toggleMute();
    if (!muted && !this.bgmStarted) {
      this.unlockAndStartBgm();
    }
    return muted;
  }

  isMuted(): boolean {
    return this.mgr.isMuted();
  }

  play(key: keyof typeof SFX_TRACKS, volume = 0.75, jitter = 0.08, minGapMs = 110): void {
    if (key === 'bgm') return;
    this.mgr.playSfx(key, { volume, jitter, minGapMs });
  }

  playShutter(): void {
    if (this.mgr.isMuted()) return;
    const ctx = this.mgr.context;
    const dest = this.mgr.sfxGain;
    if (!ctx || !dest) {
      this.play('ui_click', 0.8);
      return;
    }
    try {
      const now = ctx.currentTime;
      // Mechanical shutter double-click (filtered white noise bursts + crisp tick)
      const makeClick = (offset: number, dur: number, freq: number, gainPeak: number) => {
        const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) {
          const env = Math.pow(1 - i / sampleCount, 2.2);
          data[i] = (Math.random() * 2 - 1) * env;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(freq, now + offset);
        filter.Q.setValueAtTime(1.6, now + offset);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(gainPeak, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        src.start(now + offset);
      };

      makeClick(0, 0.045, 2400, 0.55);
      makeClick(0.055, 0.06, 1750, 0.42);
    } catch {
      this.play('ui_click', 0.8);
    }
  }

  /**
   * Warm, crisp kibble-pouring clatter + cozy happy marimba chime.
   */
  playFoodPour(): void {
    this.play('food_pour', 0.45, 0.06, 80);
    if (this.mgr.isMuted()) return;
    const ctx = this.mgr.context;
    const dest = this.mgr.sfxGain;
    if (!ctx || !dest) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;

      // Cascade of crisp ceramic-bowl kibble clinks rising slightly as bowl fills
      const clinkCount = 10;
      for (let i = 0; i < clinkCount; i++) {
        const offset = i * 0.028 + Math.random() * 0.012;
        const baseFreq = 920 + i * 55 + (Math.random() - 0.5) * 240;
        const dur = 0.032 + Math.random() * 0.014;

        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(baseFreq, now + offset);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.62, now + offset + dur);

        const gain = ctx.createGain();
        const peak = 0.11 + (i / clinkCount) * 0.05;
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(peak, now + offset + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

        osc.connect(gain);
        gain.connect(dest);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.005);
      }

      // Cozy two-note warm bell chime (C5 -> G5)
      const notes = [523.25, 783.99];
      notes.forEach((freq, idx) => {
        const t0 = now + 0.24 + idx * 0.075;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.14, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);

        osc.connect(gain);
        gain.connect(dest);
        osc.start(t0);
        osc.stop(t0 + 0.25);
      });
    } catch {
      // Base WAV already played above
    }
  }

  /**
   * Refreshing water-pouring stream, cute ascending water-droplet bloops, and crisp aqua shimmer.
   */
  playWaterPour(): void {
    this.play('water_splash', 0.45, 0.06, 80);
    if (this.mgr.isMuted()) return;
    const ctx = this.mgr.context;
    const dest = this.mgr.sfxGain;
    if (!ctx || !dest) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;

      // Gentle rising-pitch filtered water pour stream
      const streamDur = 0.28;
      const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * streamDur));
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        const t = i / sampleCount;
        const env = Math.sin(t * Math.PI);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(720, now);
      filter.frequency.exponentialRampToValueAtTime(1950, now + streamDur);
      filter.Q.setValueAtTime(2.6, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.16, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + streamDur);

      noiseSrc.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(dest);
      noiseSrc.start(now);

      // Cute ascending water-droplet bubble "bloop" plips
      const bloops = [
        { offset: 0.03, f0: 460, f1: 920, dur: 0.065 },
        { offset: 0.10, f0: 580, f1: 1180, dur: 0.068 },
        { offset: 0.17, f0: 720, f1: 1420, dur: 0.072 },
        { offset: 0.24, f0: 900, f1: 1720, dur: 0.085 },
      ];
      for (const b of bloops) {
        const t0 = now + b.offset;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(b.f0, t0);
        osc.frequency.exponentialRampToValueAtTime(b.f1, t0 + b.dur);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.14, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + b.dur);

        osc.connect(gain);
        gain.connect(dest);
        osc.start(t0);
        osc.stop(t0 + b.dur + 0.01);
      }

      // Light crystal water-shine bell note (E6)
      const tShine = now + 0.29;
      const shineOsc = ctx.createOscillator();
      shineOsc.type = 'sine';
      shineOsc.frequency.setValueAtTime(1318.5, tShine);
      const shineGain = ctx.createGain();
      shineGain.gain.setValueAtTime(0.001, tShine);
      shineGain.gain.linearRampToValueAtTime(0.09, tShine + 0.008);
      shineGain.gain.exponentialRampToValueAtTime(0.001, tShine + 0.22);
      shineOsc.connect(shineGain);
      shineGain.connect(dest);
      shineOsc.start(tShine);
      shineOsc.stop(tShine + 0.24);
    } catch {
      // Base WAV already played above
    }
  }

  /**
   * Soft sand-sifting brush sweeps followed by a bright, fresh sparkle-chime arpeggio.
   */
  playLitterClean(): void {
    this.play('scoop', 0.42, 0.06, 80);
    if (this.mgr.isMuted()) return;
    const ctx = this.mgr.context;
    const dest = this.mgr.sfxGain;
    if (!ctx || !dest) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;

      // Two soft rhythmic sand-sweep swooshes
      const makeSweep = (offset: number, dur: number, fStart: number, fEnd: number) => {
        const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) {
          const t = i / sampleCount;
          const env = Math.sin(t * Math.PI);
          data[i] = (Math.random() * 2 - 1) * env;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(fStart, now + offset);
        filter.frequency.exponentialRampToValueAtTime(fEnd, now + offset + dur);
        filter.Q.setValueAtTime(1.8, now + offset);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.15, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        src.start(now + offset);
      };

      makeSweep(0, 0.11, 1100, 2300);
      makeSweep(0.11, 0.11, 1400, 2700);

      // Fresh & sparkling clean ascending chime arpeggio (G5 -> B5 -> D6 -> G6)
      const chimeNotes = [783.99, 987.77, 1174.66, 1567.98];
      chimeNotes.forEach((freq, idx) => {
        const t0 = now + 0.19 + idx * 0.055;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.11 - idx * 0.01, t0 + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);

        osc.connect(gain);
        gain.connect(dest);
        osc.start(t0);
        osc.stop(t0 + 0.26);
      });
    } catch {
      // Base WAV already played above
    }
  }
}

export const gameAudio = new GameAudio();
