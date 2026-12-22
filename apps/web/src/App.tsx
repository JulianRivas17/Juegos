import { useMessages } from "./i18n/useMessages.js";

export function App() {
  const t = useMessages();
  return (
    <main className="entry">
      <h1>{t("app.title")}</h1>
      <p>{t("app.tagline")}</p>
    </main>
  );
}
