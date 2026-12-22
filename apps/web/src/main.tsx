import "./theme/fonts.css";
import "./theme/tokens.css";
import "./theme/global.css";
// Interface components share one stylesheet, loaded once here rather than by any one component.
import "./ui/ui.css";

import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.js";
import type { Locale } from "./i18n/catalog.js";
import { LocaleContext } from "./i18n/useMessages.js";
import { ErrorBoundary } from "./ui/ErrorBoundary.js";

// The studio exists only in development; this branch is removed from production builds.
const Studio = import.meta.env.DEV ? lazy(() => import("./studio/Studio.js")) : null;

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

// Until players choose a language in their profile, follow the browser.
const locale: Locale = navigator.language.toLowerCase().startsWith("es") ? "es" : "en";

createRoot(root).render(
  <StrictMode>
    <LocaleContext.Provider value={locale}>
      <ErrorBoundary>
        {Studio && window.location.pathname === "/studio" ? (
          <Suspense fallback={null}>
            <Studio />
          </Suspense>
        ) : (
          <App />
        )}
      </ErrorBoundary>
    </LocaleContext.Provider>
  </StrictMode>,
);
