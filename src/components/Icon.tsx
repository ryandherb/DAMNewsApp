// One stroke icon set for the whole app: 24px grid, round caps, 2.25 stroke.
// Icons are decorative; every button that uses one also carries visible text.
const PATHS = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z M19 11a7 7 0 0 1-14 0 M12 18v3",
  stop: "M7 7h10v10H7z",
  prev: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  pin: "M9 4h6l-1 6 3 3H7l3-3-1-6Z M12 13v7",
  save: "M12 4v11 M7 10l5 5 5-5 M5 20h14",
  latest: "M7 5l5 5 5-5 M7 12l5 5 5-5",
  clear: "M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13",
  theme: "M12 3a9 9 0 1 0 0 18Z M12 3a9 9 0 0 1 0 18",
  current: "M8 5l9 7-9 7Z",
  options: "M4 7h10 M18 7h2 M4 17h2 M10 17h10 M16 5v4 M8 15v4",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill={name === "stop" || name === "current" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
