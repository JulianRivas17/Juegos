import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { createRng, nextInt, shuffle, type RngState } from "../src/index.js";

function draw(state: RngState, maxExclusive: number, count: number): number[] {
  const values: number[] = [];
  let current = state;
  for (let i = 0; i < count; i++) {
    const next = nextInt(current, maxExclusive);
    values.push(next.value);
    current = next.state;
  }
  return values;
}

describe("createRng", () => {
  it("produces the same sequence for the same seed", () => {
    expect(draw(createRng("seed", "test"), 1000, 100)).toEqual(
      draw(createRng("seed", "test"), 1000, 100),
    );
  });

  it("produces different sequences for different seeds", () => {
    expect(draw(createRng("seed-a", "test"), 1000, 20)).not.toEqual(
      draw(createRng("seed-b", "test"), 1000, 20),
    );
  });

  it("matches HMAC-SHA256 in counter mode, computed independently", () => {
    // Stored matches are replayed from their seed, so this output must never change.
    const key = createHmac("sha256", "bgp-rng/v1")
      .update(JSON.stringify(["golden", "dice"]))
      .digest();
    const words = Array.from({ length: 8 }, (_, counter) => {
      const message = Buffer.alloc(8);
      message.writeBigUInt64BE(BigInt(counter));
      return createHmac("sha256", key).update(message).digest().readUInt32BE(0);
    });

    const state = createRng("golden", "dice");
    expect(state).toEqual({ key: key.toString("hex"), counter: 0 });
    // A bound of 2^32 never rejects, so each draw is one raw word.
    expect(draw(state, 2 ** 32, 8)).toEqual(words);
  });

  it("derives an independent sequence per stream label", () => {
    const dice = createRng("seed", "dice");
    const steal = createRng("seed", "steal");

    expect(steal.key).not.toBe(dice.key);
    expect(draw(steal, 1000, 20)).not.toEqual(draw(dice, 1000, 20));
    draw(steal, 1000, 100);
    expect(draw(dice, 1000, 20)).toEqual(draw(createRng("seed", "dice"), 1000, 20));
  });

  it("does not confuse the boundary between seed and label", () => {
    expect(createRng("ab", "c").key).not.toBe(createRng("a", "bc").key);
    expect(createRng('a","b', "c").key).not.toBe(createRng("a", 'b","c').key);
    expect(createRng("\ud800", "s").key).not.toBe(createRng("\ud801", "s").key);
  });

  it("has a state that survives a JSON round trip", () => {
    const { state } = nextInt(createRng("json", "test"), 10);
    const restored = JSON.parse(JSON.stringify(state)) as RngState;

    expect(restored).toEqual(state);
    expect(draw(restored, 1000, 20)).toEqual(draw(state, 1000, 20));
  });
});

describe("nextInt", () => {
  it("does not mutate the input state", () => {
    const state = Object.freeze(createRng("frozen", "test"));

    expect(nextInt(state, 10)).toEqual(nextInt(state, 10));
    expect(state).toEqual(createRng("frozen", "test"));
  });

  it.each([1, 2, 6, 37, 2 ** 31 + 1, 2 ** 32])("stays within [0, %d)", (maxExclusive) => {
    for (const value of draw(createRng("range", "test"), maxExclusive, 1000)) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(maxExclusive);
    }
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 32 + 1])(
    "rejects the bound %d",
    (maxExclusive) => {
      expect(() => nextInt(createRng("invalid", "test"), maxExclusive)).toThrow(RangeError);
    },
  );

  it.each(["one", "two", "three"])("is roughly uniform for seed %s", (seed) => {
    const buckets = 6;
    const samples = 60_000;
    const counts = new Array<number>(buckets).fill(0);
    for (const value of draw(createRng(seed, "test"), buckets, samples)) {
      counts[value] = (counts[value] ?? 0) + 1;
    }

    const expected = samples / buckets;
    for (const count of counts) {
      expect(Math.abs(count - expected)).toBeLessThan(expected * 0.05);
    }
  });
});

describe("shuffle", () => {
  const items = Object.freeze(Array.from({ length: 50 }, (_, index) => index));

  it("returns a permutation without mutating the input", () => {
    const result = shuffle(items, createRng("shuffle", "test"));

    expect(result.items).not.toBe(items);
    expect(result.items).not.toEqual(items);
    expect([...result.items].sort((a, b) => a - b)).toEqual(items);
    expect(items[0]).toBe(0);
  });

  it("is deterministic and advances the state", () => {
    const state = createRng("shuffle", "test");
    const result = shuffle(items, state);

    expect(shuffle(items, state)).toEqual(result);
    expect(result.state).not.toEqual(state);
  });

  it.each([[[]], [["only"]]])("handles %j without consuming randomness", (input) => {
    const state = createRng("small", "test");

    expect(shuffle(input, state)).toEqual({ items: input, state });
  });
});
