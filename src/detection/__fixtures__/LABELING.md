# Labeling rules for `cases.json`

Each case carries `expectedSubject`, `expectedVisualType`, `expectedMode`, plus `shouldTrigger`.
These rules decide the borderline calls so labels stay consistent. If a case still can't be
decided by them, label your best guess, set `ambiguous: true`, and write an `ambiguityNote`.

## Subject: what is being talked about, not which word was said
- Label the domain of the thing the lecturer is describing. Trigger words are shared across
  domains: **slope** of a demand curve is `econ`; slope of a line or tangent is `math`.
- **Growth rate** is `econ` when it's a measured quantity of an economy (GDP, prices, output);
  it is `history` when narrating a population or events across dated periods.
- Domains with no category (physics, chemistry, ...) are `other`. Flag the case if a nearby
  category is a plausible alternative.
- Negatives (`shouldTrigger: false`) are always `other` / `none` / `static`.

## Visual type: what the student should see
- **graph**: the lecturer uses curve, axis, plot, intercept or shift-on-a-diagram language,
  even if an equation is also stated. Invoking a visual wins over the equation.
- **formula**: an equation or expression is stated with no curve/axis/plot cue. Casual delivery
  ("profit's basically revenue minus cost") doesn't change the label.
- **timeline**: at least two ordered, dated (or sequenced) events. A bare list of dates with no
  events in sequence (deadlines, exam dates) is **not** a timeline: `shouldTrigger: false`.
- A case triggers (`shouldTrigger: true`) only when one of these visuals would help; vague
  references ("that curve I drew earlier") don't trigger.

## Mode
- **dynamic**: the window refers back to a visual that is already shown, with a pronoun/deictic
  plus a change verb (shift, add, change, extend, move). The earlier visual must appear in the
  same case's chunks; otherwise there is nothing to follow.
- **static**: everything else, including "suppose X shifts the curve" introduced fresh.
- Lexical lures ("now shift gears") are negatives, not dynamic.

## Ambiguous cases
`ambiguous: true` means the label is a best guess. The eval excludes these from subject and
visualType accuracy and from the category confusion matrix, but still counts them in
precision/recall. Mode is not scored yet.

Currently flagged:
- `math-graph-04`: time vs velocity axes read as physics; no physics category, so provisionally `math` (alternative: `other`).
- `econ-graph-03`: "now suppose income rises, the demand curve shifts" could be `dynamic` if the curve is already shown; nothing earlier in the window, so provisionally `static`.
- `econ-graph-04`: "a new technology shifts the supply curve" has the same static/dynamic doubt; provisionally `static`.
