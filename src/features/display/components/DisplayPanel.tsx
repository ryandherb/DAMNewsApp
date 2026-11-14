import { useId, type ReactNode } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  FONTS,
  FONT_CHOICES,
  LIMITS,
  type DisplaySettings,
  type FontRegion,
} from "../displaySettings";

interface SizeStepperProps {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  smallerLabel: string;
  largerLabel: string;
  groupLabel: string;
}

export function SizeStepper({
  value,
  min,
  max,
  step,
  onChange,
  smallerLabel,
  largerLabel,
  groupLabel,
}: SizeStepperProps) {
  return (
    <div role="group" aria-label={groupLabel} className="flex h-9 items-center rounded-md border border-input">
      <Button
        variant="ghost"
        size="sm"
        className="h-full rounded-r-none px-2.5"
        aria-label={smallerLabel}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
      >
        <Minus aria-hidden="true" />
      </Button>
      <span className="flex h-full min-w-[4.5ch] items-center justify-center border-x border-input px-2 font-mono text-sm font-medium tabular-nums">
        {value}%
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="h-full rounded-l-none px-2.5"
        aria-label={largerLabel}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        <Plus aria-hidden="true" />
      </Button>
    </div>
  );
}

function FontSelect({
  region,
  value,
  onChange,
}: {
  region: FontRegion;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        Font
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm"
      >
        {FONT_CHOICES[region].map((font) => (
          // Each option previews in its own face where the browser allows it.
          <option key={font} value={font} style={{ fontFamily: FONTS[font].stack }}>
            {FONTS[font].label}
          </option>
        ))}
      </select>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-1 p-0 text-sm font-bold">{title}</legend>
      <div className="flex flex-wrap items-end gap-3">{children}</div>
    </fieldset>
  );
}

interface DisplayPanelProps {
  settings: DisplaySettings;
  update: <K extends keyof DisplaySettings>(key: K, value: DisplaySettings[K]) => void;
  reset: () => void;
  transcriptSize: number;
  transcriptSizeLimits: { min: number; max: number; step: number };
  onTranscriptSize: (size: number) => void;
}

export function DisplayPanel({
  settings,
  update,
  reset,
  transcriptSize,
  transcriptSizeLimits,
  onTranscriptSize,
}: DisplayPanelProps) {
  return (
    <div className="flex flex-col gap-5">
      <Section title="Transcript">
        <FontSelect
          region="transcript"
          value={settings.transcriptFont}
          onChange={(v) => update("transcriptFont", v as DisplaySettings["transcriptFont"])}
        />
        <SizeStepper
          groupLabel="Transcript text size"
          smallerLabel="Smaller text"
          largerLabel="Larger text"
          value={transcriptSize}
          {...transcriptSizeLimits}
          onChange={onTranscriptSize}
        />
      </Section>

      <Section title="Chalkboard">
        <FontSelect
          region="board"
          value={settings.boardFont}
          onChange={(v) => update("boardFont", v as DisplaySettings["boardFont"])}
        />
        <SizeStepper
          groupLabel="Chalkboard size"
          smallerLabel="Smaller chalkboard text"
          largerLabel="Larger chalkboard text"
          value={settings.boardScale}
          {...LIMITS.boardScale}
          onChange={(v) => update("boardScale", v)}
        />
      </Section>

      <Section title="Buttons and labels">
        <FontSelect
          region="ui"
          value={settings.uiFont}
          onChange={(v) => update("uiFont", v as DisplaySettings["uiFont"])}
        />
        <SizeStepper
          groupLabel="Interface size"
          smallerLabel="Smaller interface"
          largerLabel="Larger interface"
          value={settings.uiScale}
          {...LIMITS.uiScale}
          onChange={(v) => update("uiScale", v)}
        />
      </Section>

      <div className="flex justify-end border-t pt-4">
        <Button variant="ghost" size="sm" onClick={reset}>
          <RotateCcw aria-hidden="true" />
          Reset fonts and sizes
        </Button>
      </div>
    </div>
  );
}
