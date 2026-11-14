import { describe, expect, it } from "vitest";
import { DEFAULT_CLASSES, classesReducer, parseClasses } from "./classes";

describe("classesReducer", () => {
  it("adds a class without changing the last-opened one", () => {
    const s = classesReducer(DEFAULT_CLASSES, { type: "add", id: "c2", name: "  ECON 101 ", subject: "econ", term: "Fall 2026" });
    expect(s.activeId).toBe("general");
    expect(s.classes.at(-1)).toEqual({ id: "c2", name: "ECON 101", subject: "econ", term: "Fall 2026" });
  });

  it("ignores a blank name", () => {
    expect(classesReducer(DEFAULT_CLASSES, { type: "add", id: "x", name: "   ", subject: "other", term: "" })).toBe(DEFAULT_CLASSES);
  });

  it("never removes the last class, and moves off a removed active one", () => {
    expect(classesReducer(DEFAULT_CLASSES, { type: "remove", id: "general" })).toBe(DEFAULT_CLASSES);
    const two = classesReducer(DEFAULT_CLASSES, { type: "add", id: "c2", name: "Bio", subject: "other", term: "" });
    const opened = classesReducer(two, { type: "select", id: "c2" });
    const removed = classesReducer(opened, { type: "remove", id: "c2" });
    expect(removed.activeId).toBe("general");
    expect(removed.classes).toHaveLength(1);
  });
});

describe("parseClasses", () => {
  it("rejects malformed storage and repairs a dangling active id", () => {
    expect(parseClasses({ classes: [] })).toEqual(DEFAULT_CLASSES);
    const parsed = parseClasses({ classes: [{ id: "a", name: "Math", subject: "math", term: "" }], activeId: "gone" });
    expect(parsed.activeId).toBe("a");
  });
});
