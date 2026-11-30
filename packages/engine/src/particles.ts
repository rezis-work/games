import { Container, Graphics } from "pixi.js";
import { CASINO_THEME } from "./theme.js";

interface Particle {
  graphic: Graphics;
  vx: number;
  vy: number;
  gravity: number;
  rotationSpeed: number;
  lifeMs: number;
  maxLifeMs: number;
  drag: number;
}

export interface BurstOptions {
  x: number;
  y: number;
  count?: number;
  colors?: readonly number[];
  speedMin?: number;
  speedMax?: number;
  gravity?: number;
  sizeMin?: number;
  sizeMax?: number;
  lifeMs?: number;
  shape?: "circle" | "rect" | "diamond";
}

export class ParticleSystem {
  readonly container = new Container();
  private readonly particles: Particle[] = [];

  burst(options: BurstOptions): void {
    const count = options.count ?? 22;
    const colors = options.colors ?? [
      CASINO_THEME.goldBright,
      CASINO_THEME.emeraldBright,
      CASINO_THEME.cyan,
    ];
    const speedMin = options.speedMin ?? 90;
    const speedMax = options.speedMax ?? 320;
    const gravity = options.gravity ?? 420;
    const sizeMin = options.sizeMin ?? 3;
    const sizeMax = options.sizeMax ?? 7;
    const maxLifeMs = options.lifeMs ?? 750;
    const shape = options.shape ?? "circle";

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const size = sizeMin + Math.random() * (sizeMax - sizeMin);
      const color = colors[Math.floor(Math.random() * colors.length)] ?? CASINO_THEME.goldBright;

      const graphic = new Graphics();
      if (shape === "rect") {
        graphic.rect(-size, -size * 0.6, size * 2, size * 1.2).fill(color);
      } else if (shape === "diamond") {
        graphic.poly([0, -size, size, 0, 0, size, -size, 0]).fill(color);
      } else {
        graphic.circle(0, 0, size).fill(color);
      }
      graphic.position.set(options.x, options.y);
      this.container.addChild(graphic);

      this.particles.push({
        graphic,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        gravity,
        rotationSpeed: (Math.random() - 0.5) * 10,
        lifeMs: 0,
        maxLifeMs: maxLifeMs * (0.7 + Math.random() * 0.5),
        drag: 0.985,
      });
    }
  }

  coinShower(width: number, _height: number, count = 36): void {
    for (let i = 0; i < count; i++) {
      const size = 6 + Math.random() * 5;
      const graphic = new Graphics();
      graphic.circle(0, 0, size).fill(CASINO_THEME.goldBright);
      graphic.circle(0, 0, size * 0.68).stroke({ color: CASINO_THEME.gold, width: 1.5 });
      graphic.position.set(Math.random() * width, -20 - Math.random() * 140);
      this.container.addChild(graphic);

      this.particles.push({
        graphic,
        vx: (Math.random() - 0.5) * 110,
        vy: 140 + Math.random() * 180,
        gravity: 340,
        rotationSpeed: (Math.random() - 0.5) * 12,
        lifeMs: 0,
        maxLifeMs: 1400 + Math.random() * 700,
        drag: 0.995,
      });
    }
  }

  update(deltaMs: number): void {
    const dt = deltaMs / 1000;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.lifeMs += deltaMs;
      if (p.lifeMs >= p.maxLifeMs) {
        this.container.removeChild(p.graphic);
        p.graphic.destroy();
        this.particles.splice(i, 1);
        continue;
      }

      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity * dt;
      p.graphic.x += p.vx * dt;
      p.graphic.y += p.vy * dt;
      p.graphic.rotation += p.rotationSpeed * dt;

      const progress = p.lifeMs / p.maxLifeMs;
      p.graphic.alpha = 1 - progress * progress;
      const scale = 1 - progress * 0.35;
      p.graphic.scale.set(scale);
    }
  }

  clear(): void {
    for (const p of this.particles) {
      this.container.removeChild(p.graphic);
      p.graphic.destroy();
    }
    this.particles.length = 0;
  }
}
