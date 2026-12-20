import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChristmasLights } from "@/components/christmas-lights";
import { EventDecorations } from "@/components/event-decorations";
import { products } from "@/data/products";
import { translations } from "@/lib/i18n";
import { isDarkOnlyEvent, musicTrack, parseEventSetting, resolveEventPreview } from "@/lib/site-events";

const css = readFileSync(resolve(process.cwd(), "app/storefront-events.css"), "utf8");
describe("Christmas event", () => {
  it("can be switched on, previewed, and has a music track", () => {
    expect(parseEventSetting({ version: 1, active: "christmas" })).toBe("christmas");
    expect(resolveEventPreview("christmas", "development")).toBe("christmas");
    expect(resolveEventPreview("christmas", "production")).toBeNull();
    expect(existsSync(resolve(process.cwd(), `public${musicTrack("christmas")}`))).toBe(true);
  });

  it("keeps the visitor's light or dark choice, while Halloween stays dark", () => {
    expect(isDarkOnlyEvent("christmas")).toBe(false);
    expect(isDarkOnlyEvent("halloween")).toBe(true);
    expect(isDarkOnlyEvent(null)).toBe(false);
  });

  it("keeps the brand's black, white and red instead of its own colours", () => {
    const christmas = [...css.matchAll(/^[^{}]*data-event="christmas"[^{}]*{([^{}]*)}/gm)].map(([, body]) => body).join("");
    expect(christmas).not.toMatch(/--(background|surface|text|border|accent)/);
    expect(christmas).not.toMatch(/button-primary|campaign-cta/);
  });

  it("shows snow that is hidden from screen readers and stops for reduced motion", () => {
    const html = renderToStaticMarkup(createElement(EventDecorations, { event: "christmas" }));
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("event-bat");
    expect(html.match(/event-snow/g)).toHaveLength(18);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.event-snow { display: none; }/);
  });

  it("hangs sparkling lights that ignore clicks and hold still for reduced motion", () => {
    expect(renderToStaticMarkup(createElement(ChristmasLights))).toBe('<canvas class="christmas-lights" aria-hidden="true"></canvas>');
    expect(css).toMatch(/\.christmas-lights {[^}]*pointer-events: none/);
    expect(readFileSync(resolve(process.cwd(), "components/christmas-lights.tsx"), "utf8")).toContain("prefers-reduced-motion: reduce");
    expect(readFileSync(resolve(process.cwd(), "components/site-frame.tsx"), "utf8")).toContain('activeEvent === "christmas" && <ChristmasLights />');
  });

  it("has English and Sinhala copy and its artwork", () => {
    for (const key of ["crEventChristmas", "crEventChristmasDesc", "eventChristmasBanner", "eventChristmasTitle", "eventChristmasDesc"] as const) {
      expect(translations.en[key]).toBeTruthy();
      expect(translations.si[key]).not.toBe(translations.en[key]);
    }
    for (const [, url] of css.matchAll(/url\("([^"]+)"\)/g)) expect(existsSync(resolve(process.cwd(), `public${url}`)), url).toBe(true);
  });
});

describe("tee photos", () => {
  it("leads with the printed back, then a front in the matching colour", () => {
    for (const product of products) {
      const colour = product.colors[0] === "White" ? "white" : "black";
      expect(product.images[0]).toBe(`/images/models/${product.slug.replace(/-tee$/, "")}.webp`);
      expect(product.images[1]).toMatch(new RegExp(`^/images/models/front-(man|woman)-${colour}\\.webp$`));
      expect(product.images[2]).toBe(`/images/worn/${product.slug.replace(/-tee$/, "")}.webp`);
      for (const image of product.images) expect(existsSync(resolve(process.cwd(), `public${image}`)), image).toBe(true);
    }
  });
});
