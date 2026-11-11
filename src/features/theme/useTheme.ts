import { useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";

const THEME_KEY = "app-theme";
const ORDER: readonly ThemeChoice[] = ["system", "light", "dark"];

export const THEME_LABELS: Record<ThemeChoice, string> = {
  system: "Match device",
  light: "Light",
  dark: "Dark",
};

function loadTheme(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

function applyTheme(theme: ThemeChoice) {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

/** Call once before the first render so every page starts in the saved theme. */
export function applyStoredTheme() {
  applyTheme(loadTheme());
}

// The choice lives on <html data-theme>, so CSS tokens switch without React
// re-rendering anything below; "system" removes the attribute.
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

  const cycle = () => setTheme((t) => ORDER[(ORDER.indexOf(t) + 1) % ORDER.length] ?? "system");
  return { theme, cycle };
}
