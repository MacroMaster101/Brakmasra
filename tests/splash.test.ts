import { existsSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scrollStorageKey } from "@/lib/scroll-position";
import { SPLASH_KEY, splashScript } from "@/lib/splash";

function open(pathname: string, { seen = false, reduced = false, blocked = false, type = "navigate", scrolled = 0, hash = "" } = {}) {
  const dataset: Record<string, string> = {};
  const on: Record<string, () => void> = {};
  const listen = (name: string, run: () => void) => { on[name] = run; };
  const store = new Map(seen ? [[SPLASH_KEY, "1"]] : []);
  if (scrolled) store.set(scrollStorageKey(pathname), String(scrolled));
  runInNewContext(splashScript, {
    Date, Math, setTimeout, location: { pathname, search: "", hash }, performance: { getEntriesByType: () => [{ type }] }, addEventListener: listen,
    document: { documentElement: { dataset }, addEventListener: listen },
    matchMedia: () => ({ matches: reduced }),
    sessionStorage: {
      getItem: (key: string) => { if (blocked) throw new Error("blocked"); return store.get(key) ?? null; },
      setItem: (key: string, value: string) => store.set(key, value),
    },
  });
  return { dataset, on, store };
}

describe("opening splash", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("opens on a first visit and leaves once the page has arrived", () => {
    const { dataset, on, store } = open("/");
    expect(dataset.splash).toBe("in"); expect(store.get(SPLASH_KEY)).toBe("1");
    on.DOMContentLoaded(); vi.advanceTimersByTime(1900); expect(dataset.splash).toBe("out");
    vi.advanceTimersByTime(1000); expect(dataset.splash).toBeUndefined();
  });
  it("never waits longer than four seconds for a slow page", () => {
    const { dataset } = open("/shop"); vi.advanceTimersByTime(3999); expect(dataset.splash).toBe("in");
    vi.advanceTimersByTime(1); expect(dataset.splash).toBe("out");
  });
  it.each(["pointerdown", "keydown"])("can be skipped with %s", (name) => {
    const { dataset, on } = open("/"); on[name](); expect(dataset.splash).toBe("out");
  });
  it("stays away from links to a section, such as the way back from signing in to review", () => {
    expect(open("/", { hash: "#reviews" }).dataset.splash).toBeUndefined();
    expect(open("/", { hash: "" }).dataset.splash).toBe("in");
  });
  it("plays on every refresh at the top of the home page", () => {
    expect(open("/", { seen: true, type: "reload" }).dataset.splash).toBe("in");
    expect(open("/", { seen: true }).dataset.splash).toBe("in");
  });
  it("leaves a refresh part-way down, Back, and other pages after the first to their outlines", () => {
    expect(open("/", { seen: true, type: "reload", scrolled: 900 }).dataset.splash).toBeUndefined();
    expect(open("/", { seen: true, type: "back_forward" }).dataset.splash).toBeUndefined();
    expect(open("/shop", { seen: true, type: "reload" }).dataset.splash).toBeUndefined();
  });
  it("stays away for reduced motion and when storage is blocked", () => {
    for (const options of [{ reduced: true }, { blocked: true }]) expect(open("/", options).dataset.splash).toBeUndefined();
  });
  it.each(["/checkout", "/checkout/complete", "/login", "/admin/orders", "/account", "/reset-password"])("never covers %s", (path) => {
    expect(open(path).dataset.splash).toBeUndefined();
  });
  it("has its emblem", () => { expect(existsSync("public/images/splash-emblem.webp")).toBe(true); });
});
