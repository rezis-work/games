export type EasingFn = (t: number) => number;

export const Easing = {
  linear: (t: number): number => t,
  easeInQuad: (t: number): number => t * t,
  easeOutQuad: (t: number): number => 1 - (1 - t) * (1 - t),
  easeInOutQuad: (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  easeOutCubic: (t: number): number => 1 - (1 - t) ** 3,
  easeInOutCubic: (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  easeOutQuart: (t: number): number => 1 - (1 - t) ** 4,
  easeOutQuint: (t: number): number => 1 - (1 - t) ** 5,
  easeOutBack: (t: number): number => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
  easeOutBounce: (t: number): number => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) {
      return n1 * t * t;
    }
    if (t < 2 / d1) {
      const x = t - 1.5 / d1;
      return n1 * x * x + 0.75;
    }
    if (t < 2.5 / d1) {
      const x = t - 2.25 / d1;
      return n1 * x * x + 0.9375;
    }
    const x = t - 2.625 / d1;
    return n1 * x * x + 0.984375;
  },
} as const satisfies Record<string, EasingFn>;

interface ActiveTween {
  elapsedMs: number;
  durationMs: number;
  easing: EasingFn;
  onUpdate: (easedProgress: number, rawProgress: number) => void;
  resolve: () => void;
  cancelled: boolean;
}

export interface TweenOptions {
  durationMs: number;
  easing?: EasingFn;
  onUpdate: (easedProgress: number, rawProgress: number) => void;
}

export class TweenManager {
  private readonly active = new Set<ActiveTween>();

  animate(options: TweenOptions): Promise<void> {
    if (options.durationMs <= 0) {
      options.onUpdate(1, 1);
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      const tween: ActiveTween = {
        elapsedMs: 0,
        durationMs: options.durationMs,
        easing: options.easing ?? Easing.easeOutCubic,
        onUpdate: options.onUpdate,
        resolve,
        cancelled: false,
      };
      this.active.add(tween);
    });
  }

  delay(durationMs: number): Promise<void> {
    return this.animate({
      durationMs,
      easing: Easing.linear,
      onUpdate: () => {},
    });
  }

  update(deltaMs: number): void {
    if (deltaMs <= 0 || this.active.size === 0) {
      return;
    }
    for (const tween of [...this.active]) {
      if (tween.cancelled) {
        this.active.delete(tween);
        continue;
      }
      tween.elapsedMs += deltaMs;
      const raw = Math.min(1, tween.elapsedMs / tween.durationMs);
      const eased = tween.easing(raw);
      tween.onUpdate(eased, raw);
      if (raw >= 1) {
        this.active.delete(tween);
        tween.resolve();
      }
    }
  }

  clear(): void {
    for (const tween of this.active) {
      tween.cancelled = true;
      tween.resolve();
    }
    this.active.clear();
  }

  get activeCount(): number {
    return this.active.size;
  }
}
