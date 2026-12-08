import type { TileStatus } from "./logic.js";

class WordBattleSoundEngine {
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
    type: OscillatorType = "sine",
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
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playKeyTap(): void {
    this.playTone(540, 0.045, "triangle", 0.05);
  }

  playBackspace(): void {
    this.playTone(320, 0.05, "triangle", 0.045);
  }

  playTileReveal(tiles: readonly TileStatus[]): void {
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i]!;
      const delay = i * 0.095;
      if (tile === "correct") {
        this.playTone(523.25 + i * 55, 0.16, "triangle", 0.09, delay);
      } else if (tile === "present") {
        this.playTone(392 + i * 22, 0.13, "sine", 0.07, delay);
      } else {
        this.playTone(210, 0.09, "sine", 0.04, delay);
      }
    }
  }

  playInvalid(): void {
    this.playTone(170, 0.11, "sawtooth", 0.06, 0);
    this.playTone(145, 0.13, "sawtooth", 0.06, 0.09);
  }

  playHintUnlock(): void {
    this.playTone(659.25, 0.12, "sine", 0.07, 0);
    this.playTone(880, 0.16, "triangle", 0.08, 0.08);
    this.playTone(1174.66, 0.22, "sine", 0.07, 0.16);
  }

  playCountdownTick(urgent: boolean): void {
    this.playTone(urgent ? 880 : 620, 0.06, "square", urgent ? 0.06 : 0.035);
  }

  playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      this.playTone(notes[i]!, 0.28, "triangle", 0.1, i * 0.11);
    }
  }

  playDefeat(): void {
    this.playTone(392, 0.2, "sine", 0.07, 0);
    this.playTone(329.63, 0.22, "sine", 0.07, 0.16);
    this.playTone(261.63, 0.32, "sine", 0.07, 0.34);
  }

  playEmojiPop(): void {
    this.playTone(740, 0.07, "sine", 0.05, 0);
    this.playTone(980, 0.08, "sine", 0.05, 0.05);
  }
}

export const wordBattleAudio = new WordBattleSoundEngine();
