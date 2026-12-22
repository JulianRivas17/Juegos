/** Narrows a value that the surrounding code guarantees to exist, and fails loudly if not. */
export function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("Expected a value to be present");
  return value;
}
