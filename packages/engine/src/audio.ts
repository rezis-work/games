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

  private playNoiseBurst(params: {
    duration: number;
    freq: number;
    endFreq?: number;
    q?: number;
    gain?: number;
    delay?: number;
    filterType?: BiquadFilterType;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + (params.delay ?? 0);
    const length = Math.max(16, Math.floor(ctx.sampleRate * params.duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const env = (1 - i / length) ** 1.6;
      channel[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = params.filterType ?? "bandpass";
    filter.frequency.setValueAtTime(params.freq, now);
    if (params.endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, params.endFreq),
        now + params.duration,
      );
    }
    filter.Q.setValueAtTime(params.q ?? 2.0, now);

    const amp = ctx.createGain();
    const peak = Math.max(0.0001, this.volume * (params.gain ?? 0.4));
    amp.gain.setValueAtTime(peak, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + params.duration);

    noise.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);
    noise.start(now);
  }

  /** Crisp hardwood checker placement clack (Backgammon / Domino / Chess feel) */
  woodClack(pitchMultiplier = 1): void {
    const p = Math.max(0.6, Math.min(1.6, pitchMultiplier));
    // Surface transient click
    this.playNoiseBurst({
      duration: 0.028,
      freq: 1750 * p,
      endFreq: 950 * p,
      q: 2.8,
      gain: 0.52,
    });
    // Hollow wooden board resonance
    this.playTone({
      freq: 330 * p,
      endFreq: 148 * p,
      duration: 0.055,
      type: "triangle",
      gain: 0.48,
    });
    this.playTone({
      freq: 690 * p,
      endFreq: 420 * p,
      duration: 0.03,
      type: "sine",
      gain: 0.24,
    });
  }

  /** Realistic tumbling ivory dice rattle & multi-bounce clatter on wooden board */
  diceRoll(isDoubles = false): void {
    const bounces: readonly { delay: number; freq: number; gain: number }[] = [
      { delay: 0.0, freq: 2450, gain: 0.42 },
      { delay: 0.045, freq: 2050, gain: 0.5 },
      { delay: 0.095, freq: 2680, gain: 0.46 },
      { delay: 0.165, freq: 1850, gain: 0.54 },
      { delay: 0.25, freq: 2300, gain: 0.38 },
      { delay: 0.34, freq: 1920, gain: 0.28 },
    ];
    for (const b of bounces) {
      this.playNoiseBurst({
        duration: 0.024,
        freq: b.freq,
        endFreq: b.freq * 0.65,
        q: 3.6,
        gain: b.gain,
        delay: b.delay,
      });
      this.playTone({
        freq: b.freq * 0.44,
        endFreq: b.freq * 0.22,
        duration: 0.028,
        type: "triangle",
        gain: b.gain * 0.42,
        delay: b.delay,
      });
    }
    if (isDoubles) {
      // Celebratory golden chime on doubles
      this.playTone({
        freq: 659.25,
        duration: 0.18,
        type: "triangle",
        gain: 0.36,
        delay: 0.37,
      });
      this.playTone({
        freq: 987.77,
        duration: 0.24,
        type: "triangle",
        gain: 0.4,
        delay: 0.44,
      });
    }
  }

  /** Punchy hardwood smack + secondary bar bounce when hitting an opponent's blot */
  checkerHit(): void {
    // Primary knock impact
    this.playNoiseBurst({
      duration: 0.042,
      freq: 2200,
      endFreq: 720,
      q: 2.2,
      gain: 0.65,
    });
    this.playTone({
      freq: 420,
      endFreq: 115,
      duration: 0.085,
      type: "triangle",
      gain: 0.62,
    });
    this.playTone({
      freq: 195,
      endFreq: 68,
      duration: 0.11,
      type: "sine",
      gain: 0.45,
    });
    // Secondary clack as the hit checker lands on the center bar
    this.playNoiseBurst({
      duration: 0.03,
      freq: 1550,
      endFreq: 850,
      q: 3.0,
      gain: 0.4,
      delay: 0.11,
    });
    this.playTone({
      freq: 290,
      endFreq: 140,
      duration: 0.05,
      type: "triangle",
      gain: 0.35,
      delay: 0.11,
    });
  }

  /** Smooth wooden tray slide + pleasant chime when bearing off a checker */
  bearOff(): void {
    this.playNoiseBurst({
      duration: 0.065,
      freq: 1100,
      endFreq: 2100,
      q: 1.8,
      gain: 0.32,
    });
    this.playTone({
      freq: 587.33,
      duration: 0.14,
      type: "triangle",
      gain: 0.38,
      delay: 0.03,
    });
    this.playTone({
      freq: 880,
      duration: 0.18,
      type: "sine",
      gain: 0.34,
      delay: 0.085,
    });
  }

  /** Soft reverse wooden pick-up & slide sound when undoing a move */
  undoMove(): void {
    this.playNoiseBurst({
      duration: 0.055,
      freq: 1500,
      endFreq: 800,
      q: 1.7,
      gain: 0.28,
    });
    this.playTone({
      freq: 360,
      endFreq: 510,
      duration: 0.075,
      type: "triangle",
      gain: 0.32,
      delay: 0.015,
    });
  }

  /** Crisp double-chime confirmation click when locking in a turn */
  turnConfirm(): void {
    this.playTone({ freq: 523.25, duration: 0.09, type: "triangle", gain: 0.34 });
    this.playTone({
      freq: 783.99,
      duration: 0.13,
      type: "triangle",
      gain: 0.36,
      delay: 0.055,
    });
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
