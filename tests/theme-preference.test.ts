import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveTheme } from "@/lib/theme-preference";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("theme preference", () => {
  it("shows dark during a dark-only event whatever the visitor chose", () => {
    expect(resolveTheme(true, "light", false)).toBe("dark");
    expect(resolveTheme(true, null, false)).toBe("dark");
  });

  it("follows the visitor's choice, then the system, when no event runs", () => {
    expect(resolveTheme(false, "light", true)).toBe("light");
    expect(resolveTheme(false, "dark", false)).toBe("dark");
    expect(resolveTheme(false, null, true)).toBe("dark");
    expect(resolveTheme(false, "junk", false)).toBe("light");
  });

  it("forces dark for a dark-only event in the head script before the first paint", () => {
    const layout = read("app/layout.tsx");
    expect(layout).toContain("data-event={activeEvent ?? undefined}");
    expect(layout).toContain('data-event-theme={isDarkOnlyEvent(activeEvent) ? "dark" : undefined}');
    const script = layout.slice(layout.indexOf("__html:"), layout.indexOf("</head>"));
    expect(script.indexOf("dataset.eventTheme==='dark'")).toBeGreaterThan(-1);
    expect(script.indexOf("dataset.eventTheme")).toBeLessThan(script.indexOf("matchMedia"));
  });

  it("never overwrites the saved preference while applying an event", () => {
    expect(read("lib/theme-preference.ts")).not.toContain("setItem");
    expect(read("app/layout.tsx")).not.toContain("setItem");
  });

  it("re-applies the preference in an open tab when the event changes", () => {
    expect(read("components/site-frame.tsx")).toContain("useEffect(applyThemePreference, [activeEvent])");
    expect(read("components/theme-toggle.tsx")).toContain("applyThemePreference()");
  });
});
