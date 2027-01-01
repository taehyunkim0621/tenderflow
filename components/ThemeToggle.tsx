"use client"; // it reads and changes things that only exist in the browser

import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

// The theme is not React state: it comes from <html data-theme> (a choice made here) or
// from the computer's setting. useSyncExternalStore is React's way to show such a value.
const listeners = new Set<() => void>();
const computerIsDark = () => window.matchMedia("(prefers-color-scheme: dark)");
const computerTheme = (): Theme => (computerIsDark().matches ? "dark" : "light");
const shownTheme = () => (document.documentElement.dataset.theme as Theme | undefined) ?? computerTheme();

function subscribe(listener: () => void) {
  listeners.add(listener);
  const computer = computerIsDark();
  computer.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    computer.removeEventListener("change", listener);
  };
}

function choose(theme: Theme) {
  // Choosing what the computer already uses means "follow the computer" again.
  const follow = theme === computerTheme();
  if (follow) delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    // Remembered in this browser. layout.tsx puts it back on the next visit.
    if (follow) localStorage.removeItem("theme");
    else localStorage.setItem("theme", theme);
  } catch {
    // Storage can be blocked. The choice then lasts until the page is reloaded.
  }
  listeners.forEach((listener) => listener());
}

export function ThemeToggle() {
  // The server cannot know the theme, so it draws the light one (the third argument).
  const theme = useSyncExternalStore(subscribe, shownTheme, () => "light" as Theme);
  const next: Theme = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => choose(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border text-muted hover:bg-surface-muted hover:text-foreground"
    >
      {/* The icon shows what a click gives you: a moon for dark, a sun for light. */}
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {next === "dark" ? (
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
      </svg>
    </button>
  );
}
