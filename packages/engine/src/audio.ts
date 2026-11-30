/**
 * Procedural WebAudio SFX synthesizer for casino games.
 * Generates tactile ticks, chip clacks, card flips, rising gem chimes,
 * fanfare win chords, and explosion thuds with zero external audio assets.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.35;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
  }

  getVolume(): number {
    return this.volume;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0) {
      return null;
    }
    if (typeof window === "undefined") {
      return null;
    }
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return null;
    }
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(params: {
    freq: number;
    endFreq?: number;
    duration: number;
    type?: OscillatorType;
    gain?: number;
    delay?: number;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + (params.delay ?? 0);
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = params.type ?? "sine";
    osc.frequency.setValueAtTime(params.freq, now);
    if (params.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, params.endFreq),
        now + params.duration,
      );
    }

    const peak = this.volume * (params.gain ?? 0.5);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), now + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + params.duration);

    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + params.duration + 0.02);
  }

  click(): void {
    this.playTone({ freq: 620, endFreq: 380, duration: 0.04, type: "triangle", gain: 0.35 });
  }

  bet(): void {
    this.playTone({ freq: 880, endFreq: 1320, duration: 0.055, type: "triangle", gain: 0.4 });
    this.playTone({
      freq: 440,
      endFreq: 660,
      duration: 0.07,
      type: "sine",
      gain: 0.3,
      delay: 0.02,
    });
  }

  tick(pitchMultiplier = 1): void {
    this.playTone({
      freq: 900 * pitchMultiplier,
      endFreq: 420 * pitchMultiplier,
      duration: 0.03,
      type: "square",
      gain: 0.16,
    });
  }

  gem(step = 0): void {
    const semitones = Math.min(step, 16);
    const base = 523.25 * 2 ** (semitones / 12);
    this.playTone({ freq: base, duration: 0.14, type: "sine", gain: 0.45 });
    this.playTone({ freq: base * 1.5, duration: 0.18, type: "triangle", gain: 0.28, delay: 0.03 });
  }

  cardFlip(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const length = Math.floor(ctx.sampleRate * 0.06);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      channel[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, ctx.currentTime);
    filter.Q.setValueAtTime(1.5, ctx.currentTime);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(this.volume * 0.35, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.06);

    noise.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);
    noise.start();
  }

  win(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone({ freq, duration: 0.22, type: "triangle", gain: 0.4, delay: idx * 0.055 });
    });
  }

  bigWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((freq, idx) => {
      this.playTone({ freq, duration: 0.35, type: "triangle", gain: 0.45, delay: idx * 0.06 });
      this.playTone({
        freq: freq * 0.5,
        duration: 0.4,
        type: "sine",
        gain: 0.25,
        delay: idx * 0.06,
      });
    });
  }

  lose(): void {
    this.playTone({ freq: 240, endFreq: 110, duration: 0.24, type: "sawtooth", gain: 0.25 });
  }

  boom(): void {
    this.playTone({ freq: 140, endFreq: 38, duration: 0.36, type: "sawtooth", gain: 0.45 });
    this.playTone({
      freq: 95,
      endFreq: 28,
      duration: 0.42,
      type: "triangle",
      gain: 0.5,
      delay: 0.02,
    });
  }

  destroy(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
