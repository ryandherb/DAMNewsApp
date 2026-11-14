import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { DetectionSignal } from "../contracts";
import { DetectionSignals, DetectionText, detectionRuns } from "./DetectionText";

afterEach(cleanup);

const marked = (text: string, keywords: readonly string[] = []) =>
  detectionRuns(text, keywords)
    .filter((r) => r.kind !== null)
    .map((r) => [r.kind, text.slice(r.start, r.end)]);

describe("detectionRuns", () => {
  it("marks prefilter matches with no keywords", () => {
    expect(marked("take the derivative now")).toEqual([["pre", "derivative"]]);
  });

  it("lets keywords override prefilter matches and matches whole words, case-insensitively", () => {
    expect(marked("Plot the graph; paragraph", ["graph", "plot"])).toEqual([
      ["kw", "Plot"],
      ["kw", "graph"],
    ]);
  });

  it("marks the part of a keyword that spans into or out of this segment", () => {
    const kw = ["x squared plus y squared equals seven"];
    expect(marked("x squared plus y squared equals", kw)).toEqual([["kw", "x squared plus y squared equals"]]);
    expect(marked("seven", kw)).toEqual([["kw", "seven"]]);
    expect(marked("so we have x squared plus", kw)).toEqual([["kw", "x squared plus"]]);
    expect(marked("equals seven, okay", kw)).toEqual([["kw", "equals seven"]]);
  });

  it("does not mark a single short shared word", () => {
    expect(marked("we start with the", ["the Taylor series"])).toEqual([]);
  });

  it("treats keyword text literally, not as a regex", () => {
    expect(marked("f(x) and fxx", ["f(x)", ".*"])).toEqual([["kw", "f(x)"]]);
  });

  it("covers the whole text exactly once", () => {
    const text = "the slope of y equals 2x plus 1";
    const runs = detectionRuns(text, ["slope"]);
    expect(runs.map((r) => text.slice(r.start, r.end)).join("")).toBe(text);
  });

  it("handles empty text", () => {
    expect(detectionRuns("", ["x"])).toEqual([]);
  });
});

describe("DetectionText", () => {
  it("renders marks without changing the text", () => {
    const { container } = render(<DetectionText text="graph the derivative" keywords={["graph"]} />);
    expect(container.textContent).toBe("graph the derivative");
    expect(Array.from(container.querySelectorAll("mark")).map((m) => [m.dataset.kind, m.textContent])).toEqual([
      ["kw", "graph"],
      ["pre", "derivative"],
    ]);
  });

  it("never interprets transcript text as markup", () => {
    const { container } = render(<DetectionText text={'<img src=x onerror="alert(1)"> slope'} />);
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("DetectionSignals", () => {
  const signal: DetectionSignal = {
    id: "sig_1",
    sessionId: "s",
    windowText: "graph it",
    confidence: 0.9,
    subject: "math",
    visualType: "graph",
    modeHint: "static",
    keywords: ["graph"],
    startMs: 0,
    endMs: 3000,
  };

  it("shows an empty state, then one card per signal", () => {
    const { rerender } = render(<DetectionSignals signals={[]} classifier="rules" />);
    expect(screen.getByText("No visuals detected yet.")).toBeTruthy();
    rerender(<DetectionSignals signals={[signal]} classifier="rules" />);
    const region = screen.getByRole("region", { name: /Detected visuals/ });
    expect(region.querySelectorAll("li")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("graph · math · static");
  });
});
