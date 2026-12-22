/** Development-only page where the design system and the board are shown and judged. */
import "./studio.css";

import { MotionConfig } from "motion/react";
import { useEffect, useState, type ComponentType } from "react";

import { LOCALES, type Locale } from "../i18n/catalog.js";
import { LocaleContext } from "../i18n/useMessages.js";
import { usePauseWhenHidden } from "../motion/usePauseWhenHidden.js";
import { ToastProvider, TooltipProvider } from "../ui/overlays.js";
import { useStudioMessages, type StudioKey } from "./messages.js";
import { BoardSection } from "./sections/BoardSection.js";
import { CardsSection } from "./sections/CardsSection.js";
import { ComponentsSection } from "./sections/ComponentsSection.js";
import { PiecesSection } from "./sections/PiecesSection.js";
import { SoundSection } from "./sections/SoundSection.js";
import { TerrainSection } from "./sections/TerrainSection.js";

export const SECTIONS = ["board", "terrain", "pieces", "cards", "components", "sound"] as const;
export type Section = (typeof SECTIONS)[number];

const VIEWS: Record<Section, ComponentType> = {
  board: BoardSection,
  terrain: TerrainSection,
  pieces: PiecesSection,
  cards: CardsSection,
  components: ComponentsSection,
  sound: SoundSection,
};

const fromHash = (): Section => {
  const name = window.location.hash.slice(1);
  return (SECTIONS as readonly string[]).includes(name) ? (name as Section) : "board";
};

function Shell({ locale, setLocale }: { locale: Locale; setLocale: (locale: Locale) => void }) {
  const t = useStudioMessages();
  const [section, setSection] = useState<Section>(fromHash);
  useEffect(() => {
    const onHash = () => setSection(fromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const View = VIEWS[section];
  return (
    <div className="studio">
      <header className="studio-header">
        <div className="studio-brand">
          <p className="eyebrow">{t("studio.subtitle")}</p>
          <h1>{t("studio.title")}</h1>
        </div>
        <nav className="studio-nav" aria-label={t("studio.sections")}>
          <ul>
            {SECTIONS.map((name) => (
              <li key={name}>
                <a href={`#${name}`} aria-current={name === section ? "page" : undefined}>
                  {t(`section.${name}` as StudioKey)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="language" role="group" aria-label={t("studio.language")}>
          {LOCALES.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={locale === code}
              onClick={() => setLocale(code)}
            >
              {code.toUpperCase()}
            </button>
          ))}
        </div>
      </header>
      <main className="studio-main" id="main" aria-label={t(`section.${section}` as StudioKey)}>
        <View />
      </main>
    </div>
  );
}

export default function Studio() {
  const [locale, setLocale] = useState<Locale>("en");
  usePauseWhenHidden();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <LocaleContext.Provider value={locale}>
      <MotionConfig reducedMotion="user">
        <TooltipProvider>
          <ToastProvider>
            <Shell locale={locale} setLocale={setLocale} />
          </ToastProvider>
        </TooltipProvider>
      </MotionConfig>
    </LocaleContext.Provider>
  );
}
