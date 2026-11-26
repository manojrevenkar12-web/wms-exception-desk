/**
 * Every random draw is a pure function of the seed and a key, so every design sees the same
 * warehouse day and the same luck. Nothing here depends on which design is being scored.
 */

function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(a: number): number {
  let t = (a + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A uniform number in [0, 1) for this seed and key. */
export function unit(seed: number, ...key: (string | number)[]): number {
  return mulberry32(fnv1a(`${seed}|${key.join("|")}`));
}

export function intBetween(seed: number, min: number, max: number, ...key: (string | number)[]): number {
  return min + Math.floor(unit(seed, ...key) * (max - min + 1));
}

/** Pick by weights; `weights` need not sum to 1. */
export function weighted<T>(seed: number, items: T[], weights: number[], ...key: (string | number)[]): T {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = unit(seed, ...key) * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}
