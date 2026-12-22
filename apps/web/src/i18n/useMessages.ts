import { createContext, useCallback, useContext } from "react";

import { plural, type Locale, type Values } from "./catalog.js";
import { translate, type MessageKey } from "./messages.js";

export const LocaleContext = createContext<Locale>("en");

export type Translate = (key: MessageKey, values?: Values) => string;

export function useMessages(): Translate {
  const locale = useContext(LocaleContext);
  return useCallback<Translate>((key, values) => translate(locale, key, values), [locale]);
}

/** Keys that have a singular form under `<key>.one`. */
export type CountedKey = {
  [K in MessageKey]: `${K}.one` extends MessageKey ? K : never;
}[MessageKey];

/** The key for a count: the singular form for exactly one, the plural for anything else. */
export function counted(key: CountedKey, count: number): MessageKey {
  return plural(count, `${key}.one`, key) as MessageKey;
}
