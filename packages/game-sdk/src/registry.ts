import type { AnyGameLogic } from "./contract.js";
import type { GameManifest } from "./types.js";

export class GameRegistry {
  private readonly games = new Map<string, AnyGameLogic>();

  register(logic: AnyGameLogic): this {
    const { slug } = logic.manifest;
    if (this.games.has(slug)) {
      throw new Error(`Game with slug "${slug}" is already registered`);
    }
    this.games.set(slug, logic);
    return this;
  }

  get(slug: string): AnyGameLogic | undefined {
    return this.games.get(slug);
  }

  getOrThrow(slug: string): AnyGameLogic {
    const logic = this.games.get(slug);
    if (!logic) {
      throw new Error(`Unknown game slug: "${slug}"`);
    }
    return logic;
  }

  listManifests(): GameManifest[] {
    return Array.from(this.games.values(), (g) => g.manifest);
  }

  has(slug: string): boolean {
    return this.games.has(slug);
  }
}
