import { cn } from "@/lib/utils";

/**
 * The Tangent mark: a curve with its tangent line touching it at one point.
 * Decorative next to the wordmark, so screen readers skip it.
 */
export function TangentLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("size-9 shrink-0", className)} aria-hidden="true" focusable="false">
      <rect x="2" y="2" width="44" height="44" rx="11" fill="var(--brand-paper)" stroke="var(--brand-ink)" strokeWidth="2.5" />
      <path
        d="M13.5 39.5 C21 37.5 21.5 28.5 26 24 C30.5 19.5 29 10.5 35 6.5"
        fill="none"
        stroke="var(--brand-teal)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path d="M7.5 34.5 L41 16.4" stroke="var(--brand-orange)" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="26" cy="24" r="3.4" fill="var(--brand-orange)" />
    </svg>
  );
}

/** The app's name as set in the logo: lowercase, in a heavy display serif. */
export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("font-wordmark font-black text-brand-ink", className)}>tangent</span>;
}
