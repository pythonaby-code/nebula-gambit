const VOL_KEY = 'nebula_gambit_volume';
const MUTE_KEY = 'nebula_gambit_mute';

export type SoundEffect =
  | 'pickup'
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'illegal'
  | 'promotion'
  | 'gameStart'
  | 'victory'
  | 'defeat'
  | 'draw'
  | 'uiClick'
  | 'chat'
  | 'clockTick'
  | 'astraCast';

export class SoundManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.72;
  private muted = false;

  constructor() {
    try {
      const savedVol = localStorage.getItem(VOL_KEY);
      if (savedVol !== null) {
        const parsed = parseFloat(savedVol);
        if (!Number.isNaN(parsed)) this.volume = Math.min(1, Math.max(0, parsed));
      }
      const savedMute = localStorage.getItem(MUTE_KEY);
      if (savedMute !== null) this.muted = savedMute === '1';
    } catch {
      // ignore storage failures
    }
  }

  getVolume(): number {
    return this.volume;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVolume(vol: number): void {
    this.volume = Math.min(1, Math.max(0, vol));
    if (this.volume > 0 && this.muted) this.muted = false;
    this.persist();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.persist();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.persist();
    return this.muted;
  }

  private persist(): void {
    try {
      localStorage.setItem(VOL_KEY, String(this.volume));
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private buildNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.5);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  play(effect: SoundEffect): void {
    if (this.muted || this.volume <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const g = this.volume;

    switch (effect) {
      case 'pickup':
        this.woodTap(now, 0.22 * g, 240, 0.045, 0.35);
        break;
      case 'move':
        this.woodTap(now, 0.65 * g, 165 + Math.random() * 35, 0.085, 0.65);
        break;
      case 'capture':
        this.woodTap(now, 0.72 * g, 220 + Math.random() * 30, 0.07, 0.9);
        this.woodTap(now + 0.042, 0.55 * g, 130 + Math.random() * 20, 0.11, 0.55);
        break;
      case 'castle':
        this.woodTap(now, 0.58 * g, 175, 0.08, 0.6);
        this.woodTap(now + 0.18, 0.62 * g, 150, 0.09, 0.62);
        break;
      case 'check':
        this.chime(now, 0.34 * g, [587.33, 880], 0.45);
        break;
      case 'illegal':
        this.woodTap(now, 0.48 * g, 92, 0.14, 0.2);
        this.woodTap(now + 0.075, 0.3 * g, 78, 0.12, 0.15);
        break;
      case 'promotion':
        this.chime(now, 0.35 * g, [523.25, 659.25, 783.99, 1046.5], 0.32, 0.075);
        break;
      case 'gameStart':
        this.chime(now, 0.28 * g, [392.0, 523.25, 659.25], 0.4, 0.08);
        break;
      case 'victory':
        this.chime(now, 0.34 * g, [523.25, 659.25, 783.99, 1046.5], 0.68, 0.11);
        break;
      case 'defeat':
        this.chime(now, 0.3 * g, [392.0, 349.23, 311.13, 261.63], 0.62, 0.14);
        break;
      case 'draw':
        this.chime(now, 0.28 * g, [440, 440, 523.25], 0.48, 0.12);
        break;
      case 'uiClick':
        this.sineTick(now, 0.16 * g, 640, 0.045);
        break;
      case 'chat':
        this.chime(now, 0.18 * g, [698.46, 932.33], 0.18, 0.06);
        break;
      case 'clockTick':
        this.sineTick(now, 0.14 * g, 980, 0.032);
        break;
      case 'astraCast':
        this.cosmicShimmer(now, 0.32 * g);
        break;
    }
  }

  private woodTap(startTime: number, gainAmt: number, baseFreq: number, dur: number, noiseMix: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.45, startTime);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.52, startTime + dur);

    oscGain.gain.setValueAtTime(0.001, startTime);
    oscGain.gain.linearRampToValueAtTime(gainAmt, startTime + 0.004);
    oscGain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);

    if (this.noiseBuffer && noiseMix > 0) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950 + baseFreq * 2.1, startTime);
      filter.Q.setValueAtTime(2.4, startTime);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, startTime);
      nGain.gain.linearRampToValueAtTime(gainAmt * noiseMix * 0.7, startTime + 0.002);
      nGain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur * 0.6);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      src.start(startTime);
      src.stop(startTime + dur * 0.7 + 0.02);
    }
  }

  private sineTick(startTime: number, gainAmt: number, freq: number, dur: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.7, startTime + dur);
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(gainAmt, startTime + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.01);
  }

  private chime(startTime: number, gainAmt: number, freqs: number[], dur: number, stagger = 0): void {
    if (!this.ctx) return;
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const t = startTime + idx * stagger;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(gainAmt / Math.max(1, Math.sqrt(freqs.length)), t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);

      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    });
  }

  private cosmicShimmer(startTime: number, gainAmt: number): void {
    if (!this.ctx) return;
    const freqs = [196, 293.66, 440, 659.25, 987.77];
    freqs.forEach((f, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = i < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.96, startTime);
      osc.frequency.exponentialRampToValueAtTime(f * 1.04, startTime + 0.9);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(600, startTime);
      filter.frequency.exponentialRampToValueAtTime(2600, startTime + 0.35);
      filter.frequency.exponentialRampToValueAtTime(750, startTime + 1.1);

      g.gain.setValueAtTime(0.0005, startTime);
      g.gain.linearRampToValueAtTime(gainAmt * (i < 2 ? 0.25 : 0.14), startTime + 0.18 + i * 0.04);
      g.gain.exponentialRampToValueAtTime(0.0006, startTime + 1.2);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 1.25);
    });
  }
}
