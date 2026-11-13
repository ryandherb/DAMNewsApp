import { useEffect, useState } from "react";

export type ThemeChoice = "light" | "dark";

const THEME_KEY = "app-theme";

export const THEME_LABELS: Record<ThemeChoice, string> = {
  light: "Light",
  dark: "Dark",
};

// Light is the default for everyone; only an explicit choice of dark changes it.
function loadTheme(): ThemeChoice {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyTheme(theme: ThemeChoice) {
  document.documentElement.setAttribute("data-theme", theme);
}

/** Call once before the first render so every page starts in the saved theme. */
export function applyStoredTheme() {
  applyTheme(loadTheme());
}

export function useTheme() {
  const [theme, setTheme] = useState<ThemeChoice>(loadTheme);

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Private browsing can block storage; the choice just won't persist.
    }
  }, [theme]);

  const toggle = () => setTheme((t) => (t === "dark" ? "light" : "dark"));
  return { theme, toggle };
}
