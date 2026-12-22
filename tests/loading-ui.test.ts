import { existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
const route = vi.hoisted(() => ({ query: "" }));
vi.mock("@/components/auth-shell", async () => {
  const { createElement: h } = await import("react");
  return { AuthShell: ({ titleKey, children }: { titleKey?: string; children: React.ReactNode }) => h("div", { "data-title": titleKey }, children) };
});
vi.mock("@/components/content-provider", () => ({ usePageCopy: (_page: string, _lang: string, copy: unknown) => copy }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(route.query) }));
vi.mock("@/components/language-provider", async () => {
  const { translations } = await import("@/lib/i18n");
  return { useLanguage: () => ({ t: translations.en, lang: "en" }) };
});
import { AboutLoadingState, AuthLoadingState, CartLoadingState, CheckoutLoadingState, ContactLoadingState, DashboardLoadingState, HomeLoadingState, JournalLoadingState, LegalLoadingState, OrderStatusLoadingState, ProductLoadingState, ShopLoadingState } from "@/components/loading-states";
describe("storefront loading states", () => {
  it("outlines every public page in its own layout, without photos", () => {
    const screens = {
      "campaign-hero": createElement(HomeLoadingState),
      "about-campaign": createElement(AboutLoadingState),
      "contact-editorial-grid": createElement(ContactLoadingState),
      "journal-feature": createElement(JournalLoadingState),
      "legal-layout": createElement(LegalLoadingState, { document: "terms" }),
      "checkout-shell": createElement(CheckoutLoadingState),
      "loading-product-detail": createElement(ProductLoadingState),
      "loading-cart-layout": createElement(CartLoadingState),
      "loading-dashboard-table": createElement(DashboardLoadingState),
    };
    for (const [layout, element] of Object.entries(screens)) {
      const html = renderToStaticMarkup(element);
      expect(html).toContain(layout); expect(html).toContain("loading-block");
      expect(html).toContain('role="status"'); expect(html).toContain('aria-busy="true"'); expect(html).toContain('aria-hidden="true"'); expect(html).not.toContain("<img");
    }
  });
  it("keeps the sign-in heading but offers no usable form while it checks the visitor", () => {
    const html = renderToStaticMarkup(AuthLoadingState({ titleKey: "loginTitle", fields: 2 }));
    expect(html).toContain('data-title="loginTitle"'); expect(html).toContain('aria-busy="true"'); expect(html).not.toMatch(/<(input|form|button)/);
  });
  it("never hints at a payment result before it is known", () => {
    expect(renderToStaticMarkup(createElement(OrderStatusLoadingState))).not.toMatch(/paid|confirmed|thank/i);
  });
  it("has no site-wide or parent loading screen that would flash before a page's own", () => {
    for (const parent of ["app", "app/shop", "app/blog", "app/checkout"]) expect(existsSync(`${parent}/loading.tsx`)).toBe(false);
  });
  it("uses a grid for the shop but not for saved and upcoming destinations", () => {
    route.query = ""; expect(renderToStaticMarkup(createElement(ShopLoadingState))).toContain("product-grid");
    for (const query of ["saved=1", "category=hoodies", "category=bags"]) { route.query=query; expect(renderToStaticMarkup(createElement(ShopLoadingState))).not.toContain("product-grid"); }
  });
});
