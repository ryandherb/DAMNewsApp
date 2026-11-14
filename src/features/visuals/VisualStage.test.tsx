import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useReducer } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { VisualStage } from "./components/VisualStage";
import { emptyVisuals, visualsReducer } from "./visualsState";

function Harness() {
  const [state, dispatch] = useReducer(visualsReducer, emptyVisuals);
  return <VisualStage state={state} dispatch={dispatch} />;
}

afterEach(cleanup);

describe("VisualStage", () => {
  it("shows an empty state until visuals arrive", () => {
    render(<Harness />);
    expect(screen.getByText(/will appear here/i)).toBeTruthy();
  });

  it("renders the newest visual in a figure with a text description", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Load sample visuals" }));
    const figure = screen.getByRole("figure");
    expect(figure.textContent).toMatch(/Opportunity cost/);
    expect(figure.textContent).toMatch(/next-best alternative/);
    expect(screen.getByRole("status").textContent).toMatch(/5 of 5 \(live\)/);
  });

  it("steps back, pins, and jumps to the latest visual", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Load sample visuals" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByRole("figure").textContent).toMatch(/Mitosis stages/);

    const pin = screen.getByRole("button", { name: "Pin" });
    fireEvent.click(pin);
    expect(screen.getByRole("button", { name: "Unpin" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Jump to latest" }));
    expect(screen.getByRole("figure").textContent).toMatch(/Opportunity cost/);
  });

  it("draws a figure only from its own data, never a placeholder", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Load sample visuals" }));
    // The term card has no sketch data, so it shows its caption alone.
    expect(screen.getByRole("figure").querySelector("svg")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    const labels = Array.from(screen.getByRole("figure").querySelectorAll("svg text")).map(
      (t) => t.textContent,
    );
    expect(labels).toEqual(["Prophase", "Metaphase", "Anaphase", "Telophase"]);
  });
});
