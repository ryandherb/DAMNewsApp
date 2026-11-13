import { parsePreference, type ClassifierPreference } from "../classifierFromEnv";
import type { ColorMode } from "../render";

export const USAGE =
  "Usage: npm run demo:detection -- <transcript.txt> [--speed 1|10|0] [--color=auto|always|never] [--marks]\n" +
  "         [--json] [--out signals.jsonl] [--classifier=auto|rules|llm]";

export interface Args {
  file: string;
  speed: number;
  colorMode: ColorMode;
  marks: boolean;
  json: boolean;
  out: string | null;
  classifier: ClassifierPreference;
}

const COLOR_MODES: readonly string[] = ["auto", "always", "never"];
const isColorMode = (v: string): v is ColorMode => COLOR_MODES.includes(v);

/** Returns null on any invalid usage. Accepts both `--flag value` and `--flag=value` for value flags. */
export function parseArgs(argv: readonly string[]): Args | null {
  let file: string | undefined;
  const args: Omit<Args, "file"> = { speed: 1, colorMode: "auto", marks: false, json: false, out: null, classifier: "auto" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === undefined) return null;
    const eq = arg.indexOf("=");
    const name = arg.startsWith("--") && eq !== -1 ? arg.slice(0, eq) : arg;
    const inline = arg.startsWith("--") && eq !== -1 ? arg.slice(eq + 1) : undefined;
    const value = () => inline ?? argv[++i];
    switch (name) {
      case "--speed": {
        const speed = Number(value());
        if (!Number.isFinite(speed) || speed < 0) return null;
        args.speed = speed;
        break;
      }
      case "--color": {
        const v = value();
        if (v === undefined || !isColorMode(v)) return null;
        args.colorMode = v;
        break;
      }
      case "--classifier": {
        const pref = parsePreference(value());
        if (pref === null) return null;
        args.classifier = pref;
        break;
      }
      case "--out": {
        const v = value();
        if (v === undefined || v === "" || v.startsWith("--")) return null;
        args.out = v;
        break;
      }
      case "--marks":
        args.marks = true;
        break;
      case "--json":
        args.json = true;
        break;
      default:
        if (arg.startsWith("--") || file !== undefined) return null;
        file = arg;
    }
  }
  return file === undefined ? null : { file, ...args };
}
