import { useMemo } from "react";
import "katex/dist/katex.min.css";
import { renderLatex } from "../utils/renderLatex";

// The only component allowed to use dangerouslySetInnerHTML: the HTML comes solely
// from renderLatex, which runs KaTeX with trust disabled and size limits set.
export function KatexEquation({ latex }: { latex: string }) {
  const result = useMemo(() => renderLatex(latex), [latex]);

  if (!result.ok) {
    return <p className="visual-equation-error">This equation could not be displayed.</p>;
  }

  return (
    // Focusable so keyboard users can scroll equations wider than the stage.
    <div
      className="visual-equation"
      role="group"
      aria-label="Equation"
      tabIndex={0}
      dangerouslySetInnerHTML={{ __html: result.html }}
    />
  );
}
