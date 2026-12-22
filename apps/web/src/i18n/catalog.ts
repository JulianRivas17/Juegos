/** Typed message catalogs. Each catalog lists every key in English; Spanish must match it. */
export type Locale = "en" | "es";
export const LOCALES: readonly Locale[] = ["en", "es"];

export type Values = Record<string, string | number>;

export function format(template: string, values: Values = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
}

/** Picks the plural form: `one` for exactly 1, `other` for anything else. */
export function plural(count: number, one: string, other: string): string {
  return count === 1 ? one : other;
}
