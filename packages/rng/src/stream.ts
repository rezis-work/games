import { hmacSha256 } from "./hmac.js";

export interface SeedContext {
  readonly serverSeed: string;
  readonly clientSeed: string;
  readonly nonce: number;
  readonly cursor?: number;
}

export interface RngSource {
  nextByte(): number;
  nextBytes(count: number): Uint8Array;
  nextUint32(): number;
  /** Uniform float in [0, 1) with 32-bit resolution */
  nextFloat(): number;
  /** Unbiased integer in [0, maxExclusive) using rejection sampling */
  nextInt(maxExclusive: number): number;
  /** Unbiased integer in [minInclusive, maxInclusive] */
  nextRange(minInclusive: number, maxInclusive: number): number;
  /** Deterministic Fisher-Yates shuffle returning a new array */
  shuffle<T>(items: readonly T[]): T[];
  /** Pick a single element uniformly */
  pick<T>(items: readonly T[]): T;
  /** Pick an element according to positive weights */
  pickWeighted<T>(entries: readonly { readonly item: T; readonly weight: number }[]): T;
}

/**
 * Industry-standard Provably Fair byte stream:
 * Block i = HMAC-SHA256(serverSeed, `${clientSeed}:${nonce}:${i}`)
 * Yields an unbounded, deterministic, cryptographically unbiased stream of bytes.
 */
export class ProvablyFairRng implements RngSource {
  private readonly serverSeed: string;
  private readonly clientSeed: string;
  private readonly nonce: number;
  private cursor: number;
  private cachedBlockIndex = -1;
  private cachedBlock: Uint8Array | null = null;

  constructor(context: SeedContext) {
    if (!context.serverSeed) {
      throw new Error("serverSeed must be a non-empty string");
    }
    if (!Number.isInteger(context.nonce) || context.nonce < 0) {
      throw new Error("nonce must be a non-negative integer");
    }
    const initialCursor = context.cursor ?? 0;
    if (!Number.isInteger(initialCursor) || initialCursor < 0) {
      throw new Error("cursor must be a non-negative integer");
    }

    this.serverSeed = context.serverSeed;
    this.clientSeed = context.clientSeed;
    this.nonce = context.nonce;
    this.cursor = initialCursor;
  }

  getCursor(): number {
    return this.cursor;
  }

  private getBlock(blockIndex: number): Uint8Array {
    if (this.cachedBlockIndex !== blockIndex || this.cachedBlock === null) {
      this.cachedBlock = hmacSha256(
        this.serverSeed,
        `${this.clientSeed}:${this.nonce}:${blockIndex}`,
      );
      this.cachedBlockIndex = blockIndex;
    }
    return this.cachedBlock;
  }

  nextByte(): number {
    const blockIndex = Math.floor(this.cursor / 32);
    const offset = this.cursor % 32;
    this.cursor += 1;
    return this.getBlock(blockIndex)[offset]!;
  }

  nextBytes(count: number): Uint8Array {
    if (!Number.isInteger(count) || count < 0) {
      throw new Error("count must be a non-negative integer");
    }
    const out = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = this.nextByte();
    }
    return out;
  }

  nextUint32(): number {
    const b0 = this.nextByte();
    const b1 = this.nextByte();
    const b2 = this.nextByte();
    const b3 = this.nextByte();
    return ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
  }

  nextFloat(): number {
    // 4-byte standard provably fair float in [0, 1)
    return this.nextUint32() / 0x100000000;
  }

  nextInt(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x100000000) {
      throw new Error("maxExclusive must be an integer in [1, 2^32]");
    }
    if (maxExclusive === 1) {
      return 0;
    }
    // Rejection sampling eliminates modulo bias
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    while (true) {
      const value = this.nextUint32();
      if (value < limit) {
        return value % maxExclusive;
      }
    }
  }

  nextRange(minInclusive: number, maxInclusive: number): number {
    if (!Number.isInteger(minInclusive) || !Number.isInteger(maxInclusive)) {
      throw new Error("Range bounds must be integers");
    }
    if (maxInclusive < minInclusive) {
      throw new Error("maxInclusive must be >= minInclusive");
    }
    return minInclusive + this.nextInt(maxInclusive - minInclusive + 1);
  }

  shuffle<T>(items: readonly T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      const tmp = result[i]!;
      result[i] = result[j]!;
      result[j] = tmp;
    }
    return result;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error("Cannot pick from an empty array");
    }
    return items[this.nextInt(items.length)]!;
  }

  pickWeighted<T>(entries: readonly { readonly item: T; readonly weight: number }[]): T {
    if (entries.length === 0) {
      throw new Error("Cannot pickWeighted from an empty array");
    }
    let totalWeight = 0;
    for (const entry of entries) {
      if (!Number.isFinite(entry.weight) || entry.weight < 0) {
        throw new Error("Weights must be finite non-negative numbers");
      }
      totalWeight += entry.weight;
    }
    if (totalWeight <= 0) {
      throw new Error("Total weight must be positive");
    }
    const target = this.nextFloat() * totalWeight;
    let cumulative = 0;
    for (const entry of entries) {
      cumulative += entry.weight;
      if (target < cumulative) {
        return entry.item;
      }
    }
    return entries[entries.length - 1]!.item;
  }
}

/**
 * Fast deterministic xoshiro128** PRNG strictly for high-volume Monte Carlo RTP tests
 * (e.g. 1,000,000+ rounds). NEVER use for live casino outcomes.
 */
export class SimulationRng implements RngSource {
  private s0: number;
  private s1: number;
  private s2: number;
  private s3: number;

  constructor(seed = 0x9e3779b9) {
    // SplitMix32 initialization
    let z = seed >>> 0;
    const nextSeed = (): number => {
      z = (z + 0x9e3779b9) >>> 0;
      let t = z;
      t = Math.imul(t ^ (t >>> 16), 0x85ebca6b) >>> 0;
      t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35) >>> 0;
      return (t ^ (t >>> 16)) >>> 0;
    };
    this.s0 = nextSeed() || 1;
    this.s1 = nextSeed();
    this.s2 = nextSeed();
    this.s3 = nextSeed();
  }

  nextUint32(): number {
    const result = Math.imul(((this.s1 * 5) << 7) | ((this.s1 * 5) >>> 25), 9) >>> 0;
    const t = (this.s1 << 9) >>> 0;
    this.s2 ^= this.s0;
    this.s3 ^= this.s1;
    this.s1 ^= this.s2;
    this.s0 ^= this.s3;
    this.s2 ^= t;
    this.s3 = ((this.s3 << 11) | (this.s3 >>> 21)) >>> 0;
    return result;
  }

  nextByte(): number {
    return this.nextUint32() & 0xff;
  }

  nextBytes(count: number): Uint8Array {
    const out = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = this.nextByte();
    }
    return out;
  }

  nextFloat(): number {
    return this.nextUint32() / 0x100000000;
  }

  nextInt(maxExclusive: number): number {
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    while (true) {
      const value = this.nextUint32();
      if (value < limit) {
        return value % maxExclusive;
      }
    }
  }

  nextRange(minInclusive: number, maxInclusive: number): number {
    return minInclusive + this.nextInt(maxInclusive - minInclusive + 1);
  }

  shuffle<T>(items: readonly T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      const tmp = result[i]!;
      result[i] = result[j]!;
      result[j] = tmp;
    }
    return result;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error("Cannot pick from an empty array");
    }
    return items[this.nextInt(items.length)]!;
  }

  pickWeighted<T>(entries: readonly { readonly item: T; readonly weight: number }[]): T {
    let totalWeight = 0;
    for (const entry of entries) {
      totalWeight += entry.weight;
    }
    const target = this.nextFloat() * totalWeight;
    let cumulative = 0;
    for (const entry of entries) {
      cumulative += entry.weight;
      if (target < cumulative) {
        return entry.item;
      }
    }
    return entries[entries.length - 1]!.item;
  }
}
