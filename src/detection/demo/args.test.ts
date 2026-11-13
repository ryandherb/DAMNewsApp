import { describe, expect, it } from "vitest";
import { parseArgs } from "./args";

describe("parseArgs", () => {
  it("applies defaults", () => {
    expect(parseArgs(["a.txt"])).toEqual({ file: "a.txt", speed: 1, colorMode: "auto", marks: false, json: false, out: null, classifier: "auto" });
  });

  it("accepts every flag, with space or = for value flags", () => {
    expect(parseArgs(["a.txt", "--speed", "0", "--color=never", "--marks", "--json", "--out", "s.jsonl", "--classifier=rules"])).toEqual({
      file: "a.txt", speed: 0, colorMode: "never", marks: true, json: true, out: "s.jsonl", classifier: "rules",
    });
    expect(parseArgs(["--out=x.jsonl", "a.txt"])?.out).toBe("x.jsonl");
  });

  it.each([
    [[]],
    [["a.txt", "b.txt"]],
    [["a.txt", "--speed", "fast"]],
    [["a.txt", "--speed"]],
    [["a.txt", "--color=pink"]],
    [["a.txt", "--out"]],
    [["a.txt", "--classifier=gpt"]],
    [["a.txt", "--nope"]],
  ])("rejects %j", (argv) => {
    expect(parseArgs(argv)).toBeNull();
  });
});
