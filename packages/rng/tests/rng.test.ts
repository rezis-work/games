import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ProvablyFairRng,
  SimulationRng,
  generateSeed,
  hashServerSeed,
  hmacSha256Hex,
  sha256Hex,
  verifyServerSeed,
} from "../src/index.js";

describe("@casino/rng cryptographic primitives", () => {
  it("matches Node.js crypto SHA-256 across diverse inputs", () => {
    const inputs = [
      "",
      "abc",
      "The quick brown fox jumps over the lazy dog",
      "a".repeat(55),
      "a".repeat(56),
      "a".repeat(64),
      "a".repeat(128),
      "casino-seed-🎰-utf8-test",
    ];

    for (const input of inputs) {
      const expected = createHash("sha256").update(input, "utf8").digest("hex");
      expect(sha256Hex(input)).toBe(expected);
    }
  });

  it("matches Node.js crypto HMAC-SHA256 including long keys (> 64 bytes)", () => {
    const cases: Array<[string, string]> = [
      ["key", "The quick brown fox jumps over the lazy dog"],
      ["server-seed-123", "client-seed-abc:0:0"],
      ["k".repeat(131), "long-key-message-test"],
      ["", ""],
    ];

    for (const [key, msg] of cases) {
      const expected = createHmac("sha256", key).update(msg, "utf8").digest("hex");
      expect(hmacSha256Hex(key, msg)).toBe(expected);
    }
  });

  it("generates unique seeds and verifies server seed hashes", () => {
    const seedA = generateSeed();
    const seedB = generateSeed();
    expect(seedA).toHaveLength(64);
    expect(seedA).not.toBe(seedB);

    const hash = hashServerSeed(seedA);
    expect(verifyServerSeed(seedA, hash)).toBe(true);
    expect(verifyServerSeed(seedB, hash)).toBe(false);
    expect(verifyServerSeed(seedA, hash.toUpperCase())).toBe(true);
  });
});

describe("ProvablyFairRng stream", () => {
  it("is 100% deterministic for identical seed contexts", () => {
    const ctx = { serverSeed: "srv-abc", clientSeed: "cli-xyz", nonce: 42 };
    const rng1 = new ProvablyFairRng(ctx);
    const rng2 = new ProvablyFairRng(ctx);

    const floats1 = Array.from({ length: 20 }, () => rng1.nextFloat());
    const floats2 = Array.from({ length: 20 }, () => rng2.nextFloat());
    expect(floats1).toEqual(floats2);
    expect(rng1.getCursor()).toBe(80);
  });

  it("produces distinct sequences across nonces and client seeds", () => {
    const a = new ProvablyFairRng({ serverSeed: "srv", clientSeed: "cli", nonce: 0 });
    const b = new ProvablyFairRng({ serverSeed: "srv", clientSeed: "cli", nonce: 1 });
    const c = new ProvablyFairRng({ serverSeed: "srv", clientSeed: "cli2", nonce: 0 });

    expect(a.nextUint32()).not.toBe(b.nextUint32());
    expect(a.nextUint32()).not.toBe(c.nextUint32());
  });

  it("spans multiple 32-byte HMAC blocks seamlessly", () => {
    const rng = new ProvablyFairRng({ serverSeed: "srv", clientSeed: "cli", nonce: 7 });
    const bytes = rng.nextBytes(100);
    expect(bytes).toHaveLength(100);
    expect(rng.getCursor()).toBe(100);

    // Resuming at cursor 32 matches byte 32 of the continuous stream
    const resumed = new ProvablyFairRng({
      serverSeed: "srv",
      clientSeed: "cli",
      nonce: 7,
      cursor: 32,
    });
    expect(Array.from(resumed.nextBytes(68))).toEqual(Array.from(bytes.slice(32)));
  });

  it("produces uniformly distributed floats and unbiased integers", () => {
    const rng = new ProvablyFairRng({
      serverSeed: "uniformity-test-server",
      clientSeed: "uniformity-test-client",
      nonce: 1,
    });

    const buckets = new Array<number>(10).fill(0);
    const samples = 20_000;
    for (let i = 0; i < samples; i++) {
      const n = rng.nextInt(10);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(10);
      buckets[n] = (buckets[n] ?? 0) + 1;
    }

    // Chi-squared check (df=9, p=0.001 critical value = 27.88)
    const expected = samples / 10;
    const chiSq = buckets.reduce((sum, obs) => sum + (obs - expected) ** 2 / expected, 0);
    expect(chiSq).toBeLessThan(27.88);
  });

  it("shuffles arrays without losing or duplicating elements", () => {
    const deck = Array.from({ length: 52 }, (_, i) => i);
    const rng = new ProvablyFairRng({ serverSeed: "s", clientSeed: "c", nonce: 99 });
    const shuffled = rng.shuffle(deck);

    expect(shuffled).toHaveLength(52);
    expect(shuffled).not.toEqual(deck);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(deck);
  });

  it("supports weighted selection accurately", () => {
    const rng = new SimulationRng(12345);
    const entries = [
      { item: "common", weight: 70 },
      { item: "rare", weight: 25 },
      { item: "jackpot", weight: 5 },
    ];
    const counts = { common: 0, rare: 0, jackpot: 0 };
    const total = 50_000;
    for (let i = 0; i < total; i++) {
      const picked = rng.pickWeighted(entries) as keyof typeof counts;
      counts[picked] += 1;
    }
    expect(counts.common / total).toBeCloseTo(0.7, 2);
    expect(counts.rare / total).toBeCloseTo(0.25, 2);
    expect(counts.jackpot / total).toBeCloseTo(0.05, 2);
  });
});
