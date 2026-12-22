import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ available: true, products: [{ slug: "real-tee" }], posts: [{ slug: "real-post" }] }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/lib/store", () => ({ readCatalog: async () => ({ available: state.available, items: state.available ? state.products : [] }) }));
vi.mock("@/lib/content", () => ({ getPublicContent: async () => ({ pages: {}, posts: state.posts }) }));

import ArticleLayout from "@/app/blog/[slug]/layout";
import ProductLayout from "@/app/shop/[slug]/layout";
import { legalDocuments } from "@/data/legal";
import { translations } from "@/lib/i18n";
import nextConfig from "@/next.config";

const open = (Layout: typeof ProductLayout, slug: string) => Layout({ children: "page", params: Promise.resolve({ slug }) });

describe("missing products and posts", () => {
  beforeEach(() => { state.available = true; });

  it("answers 404 before the page starts loading", async () => {
    await expect(open(ProductLayout, "nope")).rejects.toThrow("NOT_FOUND");
    await expect(open(ArticleLayout, "nope")).rejects.toThrow("NOT_FOUND");
  });

  it("lets real ones through", async () => {
    await expect(open(ProductLayout, "real-tee")).resolves.toBe("page");
    await expect(open(ArticleLayout, "real-post")).resolves.toBe("page");
  });

  it("never calls a product missing while the catalogue can't be read", async () => {
    state.available = false;
    await expect(open(ProductLayout, "real-tee")).resolves.toBe("page");
  });
});

describe("what the store tells shoppers", () => {
  it("shows no invented reviews", () => {
    for (const words of Object.values(translations)) {
      expect(Object.keys(words).filter((key) => /^store(Testimonials|Sample|Review)/.test(key))).toEqual([]);
    }
  });

  it("covers WhatsApp orders in both policies and languages", () => {
    for (const versions of Object.values(legalDocuments)) {
      for (const doc of Object.values(versions)) expect(JSON.stringify(doc)).toContain("WhatsApp");
    }
    expect(JSON.stringify(legalDocuments)).not.toMatch(/ordering is not open/i);
  });
});

describe("static files", () => {
  it("lets browsers reuse music and event images", async () => {
    const rules = await nextConfig.headers!();
    for (const source of ["/audio/:file*", "/images/events/:file*"]) {
      expect(rules.find((rule) => rule.source === source)?.headers).toContainEqual({ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" });
    }
  });

  it("offers an icon for older tools and a security contact", () => {
    expect(existsSync(resolve("public/favicon.ico"))).toBe(true);
    const text = readFileSync(resolve("public/.well-known/security.txt"), "utf8");
    expect(text).toMatch(/^Contact: https:/m);
    expect(Date.parse(/^Expires: (.+)$/m.exec(text)![1])).not.toBeNaN();
  });
});
