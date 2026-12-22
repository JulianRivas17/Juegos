/**
 * HMAC-SHA256 in counter mode. Outputs do not reveal the key, so observed
 * results cannot be used to predict or recover other results.
 *
 * The server must supply 32 bytes from a cryptographically secure random source
 * (for example, hex encoded) as the seed. A guessable seed makes every stream
 * guessable, whatever the algorithm.
 */
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

/** Plain data, so it can be stored inside a game state. It is secret. */
export interface RngState {
  /** Hex encoded key of one stream. */
  readonly key: string;
  /** Number of 32-bit words drawn so far. */
  readonly counter: number;
}

const UINT32_RANGE = 0x1_0000_0000;
const DOMAIN = utf8ToBytes("bgp-rng/v1");

/** Derives an independent stream for each label from the same seed. */
export function createRng(seed: string, stream: string): RngState {
  // JSON keeps the two inputs unambiguous and escapes lone surrogates.
  const input = utf8ToBytes(JSON.stringify([seed, stream]));
  return { key: bytesToHex(hmac(sha256, DOMAIN, input)), counter: 0 };
}

/** The first four bytes, big endian, of HMAC(key, counter as a 64-bit integer). */
function nextUint32({ key, counter }: RngState): { value: number; state: RngState } {
  const message = new Uint8Array(8);
  let rest = counter;
  for (let i = 7; i >= 0; i--) {
    message[i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  const [a = 0, b = 0, c = 0, d = 0] = hmac(sha256, hexToBytes(key), message);
  const value = ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
  return { value, state: { key, counter: counter + 1 } };
}

/** Returns an unbiased integer in [0, maxExclusive). */
export function nextInt(state: RngState, maxExclusive: number): { value: number; state: RngState } {
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > UINT32_RANGE) {
    throw new RangeError(`maxExclusive must be an integer from 1 to 2^32, got ${maxExclusive}`);
  }
  // Values at or above the limit would favor small results, so they are rejected.
  const limit = UINT32_RANGE - (UINT32_RANGE % maxExclusive);
  let draw = nextUint32(state);
  while (draw.value >= limit) {
    draw = nextUint32(draw.state);
  }
  return { value: draw.value % maxExclusive, state: draw.state };
}

/** Fisher-Yates shuffle of a copy of the input. */
export function shuffle<T>(items: readonly T[], state: RngState): { items: T[]; state: RngState } {
  const result = [...items];
  let current = state;
  for (let i = result.length - 1; i > 0; i--) {
    const draw = nextInt(current, i + 1);
    current = draw.state;
    const held = result[i] as T;
    result[i] = result[draw.value] as T;
    result[draw.value] = held;
  }
  return { items: result, state: current };
}
