import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EventDecorations } from "@/components/event-decorations";

const css = readFileSync(resolve(process.cwd(), "app/storefront-events.css"), "utf8");
const block = css.slice(css.indexOf(':root[data-event="halloween"]:not(:has(.dashboard-main))'));
const tokens = Object.fromEntries([...block.slice(0, block.indexOf("}")).matchAll(/(--[a-z-]+):\s*(#[0-9a-f]{6})/g)].map(([, name, value]) => [name, value]));

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe("Halloween theme", () => {
  it("meets WCAG AA on every surface", () => {
    for (const surface of ["--background", "--background-secondary", "--surface", "--surface-raised"]) {
      for (const text of ["--text", "--text-secondary", "--text-muted", "--accent-bright"]) {
        expect(contrast(tokens[text], tokens[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast("#ffffff", tokens["--accent"])).toBeGreaterThanOrEqual(4.5);
  });

  it("leaves the Control Room's own colours alone and hides the theme button", () => {
    expect(css).toContain(':root[data-event="halloween"]:not(:has(.dashboard-main))');
    expect(css).toMatch(/:root\[data-event-theme="dark"\] \.theme-toggle\s*{\s*display: none/);
  });

  it("keeps decorations out of the way of screen readers and clicks", () => {
    const html = renderToStaticMarkup(createElement(EventDecorations, { event: "halloween" }));
    expect(html).toContain('aria-hidden="true"');
    expect(html.match(/event-bat/g)).toHaveLength(3);
    expect(css).toMatch(/\.event-decorations {[^}]*pointer-events: none/);
  });

  it("shows decorations and the banner only on the storefront", () => {
    const frame = readFileSync(resolve(process.cwd(), "components/site-frame.tsx"), "utf8");
    expect(frame).toContain("activeEvent && !isFocusedAuthPage && !isDashboard && <EventDecorations");
    expect(frame).toContain("eventBanner={SITE_EVENTS.find(");
    expect(readFileSync(resolve(process.cwd(), "components/header.tsx"), "utf8")).toContain("eventBanner ? t[eventBanner] : t.storeAnnouncement");
  });

  it("stops every decoration animation for visitors who reduce motion", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.event-bat[\s\S]*animation: none/);
  });
});
