import { RESOURCES, type Resource, type ResourceCounts } from "./constants.js";

export function emptyCounts(): ResourceCounts {
  return { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 };
}

export function isResource(value: unknown): value is Resource {
  return (RESOURCES as readonly unknown[]).includes(value);
}

export function totalCards(counts: Partial<ResourceCounts>): number {
  let total = 0;
  for (const resource of RESOURCES) total += counts[resource] ?? 0;
  return total;
}

export function hasCards(hand: ResourceCounts, needed: Partial<ResourceCounts>): boolean {
  return RESOURCES.every((resource) => hand[resource] >= (needed[resource] ?? 0));
}

export function addCards(a: ResourceCounts, b: Partial<ResourceCounts>): ResourceCounts {
  const result = { ...a };
  for (const resource of RESOURCES) result[resource] += b[resource] ?? 0;
  return result;
}

export function subtractCards(a: ResourceCounts, b: Partial<ResourceCounts>): ResourceCounts {
  const result = { ...a };
  for (const resource of RESOURCES) result[resource] -= b[resource] ?? 0;
  return result;
}

/** Validates an untrusted card selection. Returns null when it is malformed. */
export function parseCounts(value: unknown): ResourceCounts | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const counts = emptyCounts();
  for (const [key, amount] of Object.entries(value)) {
    if (!isResource(key) || !Number.isSafeInteger(amount) || (amount as number) < 0) return null;
    counts[key] = amount as number;
  }
  return counts;
}
