// @vitest-environment node
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Classifier } from "../classifier";
import { shouldEscalate } from "../prefilter";
import { createDetectionServer } from "./web";

const seen: string[] = [];
const classifier: Classifier = {
  classify: async (input) => {
    seen.push(input.latestText);
    return input.latestText.includes("shift")
      ? { ok: true, value: { shouldVisualize: true, subject: "econ", visualType: "graph", modeHint: "dynamic", confidence: 0.9, keywords: ["shift"] } }
      : { ok: true, value: { shouldVisualize: true, subject: "econ", visualType: "graph", modeHint: "static", confidence: 0.9, keywords: ["demand curve"] } };
  },
};
const server = createDetectionServer({ classifier, classifierLabel: "fake" });
let base = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const post = (body: string) =>
  fetch(`${base}/api/detect`, { method: "POST", body, headers: { "content-type": "application/json" } });

describe("detection web demo server", () => {
  it("returns the real prefilter result", async () => {
    const text = "the derivative of x squared";
    const res = await post(JSON.stringify({ text }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(shouldEscalate(text));
  });

  it("rejects bad JSON, wrong shape, and oversized bodies", async () => {
    expect((await post("{nope")).status).toBe(400);
    expect((await post(JSON.stringify({ text: 5 }))).status).toBe(400);
    expect((await post(JSON.stringify({ text: "x".repeat(70_000) }))).status).toBe(413);
  });

  it("serves the page, and only allows the right methods", async () => {
    const page = await fetch(`${base}/`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect((await fetch(`${base}/api/detect`)).status).toBe(405);
    expect((await fetch(`${base}/nope`)).status).toBe(404);
  });

  it("reports which classifier is in use", async () => {
    expect(await (await fetch(`${base}/api/info`)).json()).toEqual({ classifier: "fake" });
  });

  describe("POST /api/chunk (one agent per sessionId)", () => {
    const chunk = (sessionId: string, text: string, startMs: number) =>
      fetch(`${base}/api/chunk`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId, text, startMs, endMs: startMs + 2000 }),
      }).then(async (r) => ({ status: r.status, body: await r.json() }));

    it("returns prefilter matches plus the signals this chunk produced", async () => {
      const first = await chunk("web-a", "the demand curve slopes downward", 0);
      expect(first.status).toBe(200);
      expect(first.body.escalate).toBe(true);
      expect(first.body.matches.length).toBeGreaterThan(0);
      expect(first.body.signals).toHaveLength(1);
      expect(first.body.signals[0]).toMatchObject({ id: "sig_1", sessionId: "web-a", modeHint: "static" });
    });

    it("keeps state per session: a dynamic follow-up references that session's signal only", async () => {
      await chunk("web-b", "here is the demand curve", 0);
      const follow = await chunk("web-b", "now shift it right", 3000);
      expect(follow.body.signals[0]).toMatchObject({ modeHint: "dynamic", followsSignalId: "sig_1" });
      // A different session has no signal to follow, so the same dynamic reply is downgraded to static.
      const other = await chunk("web-c", "now shift it right", 0);
      expect(other.body.signals).toHaveLength(1);
      expect(other.body.signals[0]).toMatchObject({ id: "sig_1", modeHint: "static" });
      expect(other.body.signals[0]).not.toHaveProperty("followsSignalId");
    });

    it("rejects malformed bodies and ids", async () => {
      const post = (body: unknown) =>
        fetch(`${base}/api/chunk`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.status);
      expect(await post({ sessionId: "bad id!", text: "x", startMs: 0, endMs: 1 })).toBe(400);
      expect(await post({ sessionId: "ok", text: "", startMs: 0, endMs: 1 })).toBe(400);
      expect(await post({ sessionId: "ok", text: "x", startMs: 5, endMs: 1 })).toBe(400);
      expect((await fetch(`${base}/api/chunk`)).status).toBe(405);
    });
  });
});
