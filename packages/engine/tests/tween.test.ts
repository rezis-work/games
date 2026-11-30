import { describe, expect, it } from "vitest";
import { Easing, TweenManager } from "../src/tween.js";

describe("@casino/engine TweenManager", () => {
  it("progresses tweens smoothly and resolves on completion", async () => {
    const manager = new TweenManager();
    const samples: number[] = [];
    let resolved = false;

    const promise = manager
      .animate({
        durationMs: 100,
        easing: Easing.linear,
        onUpdate: (p) => samples.push(Number(p.toFixed(2))),
      })
      .then(() => {
        resolved = true;
      });

    expect(manager.activeCount).toBe(1);
    manager.update(25);
    manager.update(25);
    manager.update(50);

    await promise;
    expect(resolved).toBe(true);
    expect(manager.activeCount).toBe(0);
    expect(samples).toEqual([0.25, 0.5, 1]);
  });

  it("easing boundaries start at 0 and end at 1", () => {
    for (const [name, fn] of Object.entries(Easing)) {
      expect(fn(0), `${name}(0)`).toBeCloseTo(0, 5);
      expect(fn(1), `${name}(1)`).toBeCloseTo(1, 5);
    }
  });
});
