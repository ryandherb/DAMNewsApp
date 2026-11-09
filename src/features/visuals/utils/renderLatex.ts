import katex from "katex";

export const MAX_LATEX_LENGTH = 2000;

export type RenderLatexResult =
  | { ok: true; html: string }
  | { ok: false; error: string };

// LaTeX is untrusted input (it originates from model output). Errors are returned
// rather than logged because KaTeX messages quote the source text.
export function renderLatex(latex: string): RenderLatexResult {
  if (latex.length > MAX_LATEX_LENGTH) {
    return { ok: false, error: `LaTeX exceeds ${MAX_LATEX_LENGTH} characters` };
  }
  try {
    const html = katex.renderToString(latex, {
      displayMode: true,
      throwOnError: true,
      trust: false,
      // "ignore" stops KaTeX from writing source text to the console.
      strict: "ignore",
      maxSize: 20,
      maxExpand: 200,
    });
    return { ok: true, html };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
