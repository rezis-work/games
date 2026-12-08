class CheckersSoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = "triangle",
    gainPeak = 0.08,
    delaySec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playSelect(): void {
    this.playTone(460, 0.045, "sine", 0.05);
  }

  playSlide(): void {
    this.playTone(230, 0.065, "triangle", 0.085);
    this.playTone(170, 0.055, "sine", 0.05, 0.025);
  }

  playCapture(chainCount = 1): void {
    const base = 320 + Math.min(chainCount, 4) * 70;
    this.playTone(base, 0.08, "triangle", 0.11);
    this.playTone(base * 1.35, 0.11, "sine", 0.08, 0.04);
  }

  playCrown(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      this.playTone(notes[i]!, 0.18, "triangle", 0.09, i * 0.065);
    }
  }

  playTick(urgent: boolean): void {
    this.playTone(urgent ? 880 : 600, 0.05, "square", urgent ? 0.055 : 0.03);
  }

  playVictory(): void {
    const notes = [440, 554.37, 659.25, 880];
    for (let i = 0; i < notes.length; i++) {
      this.playTone(notes[i]!, 0.28, "triangle", 0.1, i * 0.1);
    }
  }

  playDefeat(): void {
    this.playTone(349.23, 0.18, "sine", 0.07, 0);
    this.playTone(293.66, 0.22, "sine", 0.07, 0.16);
    this.playTone(220, 0.3, "sine", 0.07, 0.34);
  }

  playEmojiPop(): void {
    this.playTone(720, 0.065, "sine", 0.05, 0);
    this.playTone(960, 0.075, "sine", 0.05, 0.045);
  }
}

export const checkersAudio = new CheckersSoundEngine();
