// The student's presentation choices: which typeface and how large, for each
// part of the screen. Pure helpers only; the hook applies them to the page.

export const FONTS = {
  atkinson: {
    label: "Atkinson Hyperlegible",
    stack: '"Atkinson Hyperlegible Next", "Atkinson Hyperlegible", ui-sans-serif, system-ui, sans-serif',
  },
  lexend: { label: "Lexend", stack: '"Lexend", ui-sans-serif, system-ui, sans-serif' },
  system: {
    label: "System sans-serif",
    stack: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  },
  newsreader: { label: "Newsreader (serif)", stack: '"Newsreader", Georgia, serif' },
} as const;

export type FontId = keyof typeof FONTS;

/** Which faces each region offers. (A chalk handwriting face was dropped: hard to read at a glance.) */
export const FONT_CHOICES = {
  ui: ["atkinson", "lexend", "system", "newsreader"],
  transcript: ["atkinson", "lexend", "system", "newsreader"],
  board: ["lexend", "atkinson", "system", "newsreader"],
} as const satisfies Record<string, readonly FontId[]>;

export type FontRegion = keyof typeof FONT_CHOICES;

export interface DisplaySettings {
  uiFont: (typeof FONT_CHOICES.ui)[number];
  transcriptFont: (typeof FONT_CHOICES.transcript)[number];
  boardFont: (typeof FONT_CHOICES.board)[number];
  /** Interface text size, % of the browser default. Scales every rem-sized control. */
  uiScale: number;
  /** Chalkboard content size, %. */
  boardScale: number;
  /** Chalkboard's share of the desk width on wide screens, %. */
  boardShare: number;
}

export const LIMITS = {
  uiScale: { min: 100, max: 150, step: 10 },
  boardScale: { min: 75, max: 250, step: 25 },
  boardShare: { min: 35, max: 75, step: 5 },
} as const;

export const DEFAULT_SETTINGS: DisplaySettings = {
  uiFont: "atkinson",
  transcriptFont: "atkinson",
  boardFont: "lexend",
  uiScale: 100,
  boardScale: 125,
  boardShare: 60,
};

const STORAGE_KEY = "display-settings";

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function clampSetting(key: keyof typeof LIMITS, value: unknown): number {
  const { min, max } = LIMITS[key];
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : DEFAULT_SETTINGS[key];
}

/** Parses stored settings, falling back field by field so one bad value never resets the rest. */
export function parseSettings(raw: unknown): DisplaySettings {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    uiFont: pick(o.uiFont, FONT_CHOICES.ui, DEFAULT_SETTINGS.uiFont),
    transcriptFont: pick(o.transcriptFont, FONT_CHOICES.transcript, DEFAULT_SETTINGS.transcriptFont),
    boardFont: pick(o.boardFont, FONT_CHOICES.board, DEFAULT_SETTINGS.boardFont),
    uiScale: clampSetting("uiScale", o.uiScale),
    boardScale: clampSetting("boardScale", o.boardScale),
    boardShare: clampSetting("boardShare", o.boardShare),
  };
}

export function loadSettings(): DisplaySettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return parseSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: DisplaySettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private browsing can block storage; the choices just won't persist.
  }
}

/** Writes the choices to the page as CSS variables, so every region picks them up. */
export function applySettings(settings: DisplaySettings, root: HTMLElement = document.documentElement) {
  root.style.setProperty("--font-ui", FONTS[settings.uiFont].stack);
  root.style.setProperty("--font-transcript", FONTS[settings.transcriptFont].stack);
  root.style.setProperty("--font-board", FONTS[settings.boardFont].stack);
  root.style.setProperty("--board-scale", String(settings.boardScale / 100));
  root.style.setProperty("--board-share", `${settings.boardShare}%`);
  root.style.fontSize = `${settings.uiScale}%`;
}

/** Call once before the first render so pages never flash the default fonts. */
export function applyStoredSettings() {
  applySettings(loadSettings());
}
