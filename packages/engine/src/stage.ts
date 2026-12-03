import { Application, Container } from "pixi.js";
import { SoundEngine } from "./audio.js";
import { ParticleSystem } from "./particles.js";
import { CASINO_THEME } from "./theme.js";
import { TweenManager } from "./tween.js";

export interface PixiStageOptions {
  container: HTMLElement;
  backgroundColor?: number;
  signal?: AbortSignal;
  onResize?: (width: number, height: number) => void;
  onTick?: (deltaMs: number) => void;
}

/**
 * Managed PixiJS v8 viewport with HiDPI scaling, ResizeObserver,
 * integrated TweenManager, ParticleSystem, SoundEngine, WebGL->Canvas fallback,
 * and AbortSignal-safe cleanup for React StrictMode.
 */
export class PixiStage {
  app: Application;
  readonly root = new Container();
  readonly tweens = new TweenManager();
  readonly particles = new ParticleSystem();
  readonly sound = new SoundEngine();

  private readonly host: HTMLElement;
  private readonly signal?: AbortSignal;
  private readonly onResizeCallback?: (width: number, height: number) => void;
  private readonly onTickCallback?: (deltaMs: number) => void;
  private resizeObserver: ResizeObserver | null = null;
  private initialized = false;
  private destroyed = false;

  private constructor(options: PixiStageOptions) {
    this.app = new Application();
    this.host = options.container;
    this.signal = options.signal;
    this.onResizeCallback = options.onResize;
    this.onTickCallback = options.onTick;

    if (this.signal) {
      if (this.signal.aborted) {
        this.destroyed = true;
      } else {
        this.signal.addEventListener("abort", () => this.destroy(), { once: true });
      }
    }
  }

  static async create(options: PixiStageOptions): Promise<PixiStage> {
    const stage = new PixiStage(options);
    await stage.init(options.backgroundColor ?? CASINO_THEME.bgCanvas);
    return stage;
  }

  private async initApplication(
    width: number,
    height: number,
    backgroundColor: number,
  ): Promise<Application> {
    const baseOptions = {
      width,
      height,
      backgroundColor,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    };

    try {
      const webglApp = new Application();
      await webglApp.init({
        ...baseOptions,
        preference: "webgl",
        failIfMajorPerformanceCaveat: false,
      });
      return webglApp;
    } catch {
      const canvasApp = new Application();
      await canvasApp.init({
        ...baseOptions,
        preference: "canvas",
      });
      return canvasApp;
    }
  }

  private async init(backgroundColor: number): Promise<void> {
    if (this.destroyed || this.signal?.aborted) {
      return;
    }

    const width = Math.max(320, Math.floor(this.host.clientWidth || 800));
    const height = Math.max(240, Math.floor(this.host.clientHeight || 520));

    const initializedApp = await this.initApplication(width, height, backgroundColor);

    if (this.destroyed || this.signal?.aborted) {
      initializedApp.destroy(true, { children: true });
      return;
    }

    this.app = initializedApp;
    this.initialized = true;
    this.app.canvas.style.display = "block";
    this.app.canvas.style.width = "100%";
    this.app.canvas.style.height = "100%";
    this.host.appendChild(this.app.canvas);

    this.app.stage.addChild(this.root);
    this.app.stage.addChild(this.particles.container);

    this.app.ticker.add((ticker) => {
      if (this.destroyed) return;
      const deltaMs = ticker.deltaMS;
      this.tweens.update(deltaMs);
      this.particles.update(deltaMs);
      this.onTickCallback?.(deltaMs);
    });

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver((entries) => {
        if (this.destroyed || !this.initialized) return;
        const entry = entries[0];
        if (!entry) return;
        const nextW = Math.max(320, Math.floor(entry.contentRect.width));
        const nextH = Math.max(240, Math.floor(entry.contentRect.height));
        if (Math.abs(nextW - this.width) >= 2 || Math.abs(nextH - this.height) >= 2) {
          this.app.renderer.resize(nextW, nextH);
          this.onResizeCallback?.(nextW, nextH);
        }
      });
      this.resizeObserver.observe(this.host);
    }

    this.onResizeCallback?.(width, height);
  }

  get width(): number {
    return this.initialized ? this.app.screen.width : 800;
  }

  get height(): number {
    return this.initialized ? this.app.screen.height : 520;
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.tweens.clear();
    this.particles.clear();
    this.sound.destroy();

    if (this.initialized) {
      this.app.destroy(true, { children: true });
    }
  }
}
