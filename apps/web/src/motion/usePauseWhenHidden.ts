import { useEffect } from "react";

/** Stops ambient CSS animation while nobody is looking. */
export function usePauseWhenHidden(): void {
  useEffect(() => {
    const update = () => {
      document.documentElement.toggleAttribute("data-paused", document.hidden);
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
}
