/** The last line of defense: a crashed screen becomes a short, translated apology and a way back. */
import { Component, type ErrorInfo, type ReactNode } from "react";

import { useMessages } from "../i18n/useMessages.js";

function Fallback({ onReload }: { onReload: () => void }) {
  const t = useMessages();
  return (
    <main className="entry crash" role="alert">
      <h1>{t("error.title")}</h1>
      <p>{t("error.body")}</p>
      <button type="button" className="btn btn-primary btn-lg" onClick={onReload}>
        {t("error.reload")}
      </button>
    </main>
  );
}

interface Props {
  children: ReactNode;
  /** Defaults to reloading the page. */
  onReload?: () => void;
}

export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return <Fallback onReload={this.props.onReload ?? (() => window.location.reload())} />;
  }
}
