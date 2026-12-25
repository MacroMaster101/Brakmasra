import { afterEach, describe, expect, it } from "vitest";
import { site } from "@/data/site";
import { journalPosts } from "@/data/journal";
import { legalDocuments } from "@/data/legal";
import { products } from "@/data/products";
import { DELIVERY_DAYS, RETURN_DAYS } from "@/data/store-policy";
import { translations } from "@/lib/i18n";
import { articleJsonLd, breadcrumbJsonLd, defaultTitle, homeJsonLd, pageMetadata, productJsonLd } from "@/lib/seo";

const original = process.env.NEXT_PUBLIC_SITE_URL;

afterEach(() => {
  process.env.NEXT_PUBLIC_SITE_URL = original;
});

describe("pageMetadata", () => {
  it("gives each page its own share title, description, and URL", () => {
    const meta = pageMetadata({ title: "About", description: "The story.", path: "/about" });
    expect(meta.title).toBe("About");
    expect(meta.alternates).toEqual({ canonical: "/about" });
    expect(meta.openGraph).toMatchObject({ siteName: site.name, title: "About | BRAKMASRA", description: "The story.", url: "/about" });
    expect(meta.twitter).toMatchObject({ title: "About | BRAKMASRA", description: "The story." });
  });

  it("falls back to the site title and description for the home page", () => {
    const meta = pageMetadata({ path: "/" });
    expect(meta.title).toBeUndefined();
    expect(meta.description).toBe(site.description);
    expect(meta.openGraph).toMatchObject({ title: defaultTitle, url: "/" });
  });

  it("uses page images when given, the generated card otherwise", () => {
    expect(pageMetadata({ path: "/shop/x", images: ["/images/x.png"] }).openGraph).toMatchObject({ images: ["/images/x.png"] });
    expect(pageMetadata({ path: "/" }).openGraph).toMatchObject({ images: ["/opengraph-image"] });
  });
});

describe("search listing", () => {
  it("names the brand and what it sells, short enough not to be cut off", () => {
    expect(defaultTitle.startsWith("BRAKMASRA")).toBe(true);
    expect(defaultTitle).toMatch(/T-Shirts/);
    expect(defaultTitle.length).toBeLessThanOrEqual(60);
    expect(site.description.length).toBeLessThanOrEqual(160);
  });
});

describe("homeJsonLd", () => {
  it("gives the name as people type it", () => {
    for (const entry of homeJsonLd([])["@graph"]) expect(entry).toMatchObject({ name: "BRAKMASRA", alternateName: expect.arrayContaining(["Brakmasra"]) });
  });

  it("links the organization, logo, and profiles to the site origin", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://brakmasra.com/";
    const tiktok = "https://www.tiktok.com/@Brakmasraofficial";
    const [organization, website] = homeJsonLd([tiktok])["@graph"];
    expect(organization).toMatchObject({
      "@type": "Organization",
      url: "https://brakmasra.com",
      logo: "https://brakmasra.com/images/logo.png",
      sameAs: [tiktok],
    });
    expect(website).toMatchObject({ "@type": "WebSite", publisher: { "@id": "https://brakmasra.com/#organization" } });
  });

  it("leaves sameAs out when no profiles are configured", () => {
    expect(homeJsonLd([])["@graph"][0]).not.toHaveProperty("sameAs");
  });
});

describe("productJsonLd", () => {
  const [product] = products;
  const review = { id: "1", name: "Member", photo: null, rating: 4, body: "Good heavy cotton.", date: "2026-12-01", verified: true };

  it("describes the item, its price and who sells it", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://brakmasra.com";
    const data = productJsonLd({ ...product, price: 225000, stock: 0 }, null);
    expect(data).toMatchObject({ name: product.name, color: product.colors[0], size: product.sizes, material: product.fabric });
    expect(data.offers).toMatchObject({
      price: "2250.00",
      priceCurrency: "LKR",
      availability: "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@id": "https://brakmasra.com/#organization" },
    });
    for (const image of data.image) expect(image).toMatch(/^https:\/\//);
  });

  it("shows ratings only when customers have left approved reviews", () => {
    for (const reviews of [null, { count: 0, average: null, stars: [0, 0, 0, 0, 0], items: [] }]) {
      expect(productJsonLd(product, reviews)).not.toHaveProperty("aggregateRating");
      expect(productJsonLd(product, reviews)).not.toHaveProperty("review");
    }
    const data = productJsonLd(product, { count: 1, average: 4, stars: [0, 0, 0, 1, 0], items: [review] });
    expect(data).toMatchObject({
      aggregateRating: { ratingValue: 4, reviewCount: 1 },
      review: [{ author: { name: "Member" }, datePublished: "2026-12-01", reviewBody: "Good heavy cotton.", reviewRating: { ratingValue: 4 } }],
    });
  });
});

describe("store rules", () => {
  it("give one return rule to search engines, the terms, the home page and product pages, in both languages", () => {
    const policy = { applicableCountry: "LK", merchantReturnDays: RETURN_DAYS };
    expect(productJsonLd(products[0], null).offers.hasMerchantReturnPolicy).toMatchObject(policy);
    expect(homeJsonLd([])["@graph"][0]).toMatchObject({ hasMerchantReturnPolicy: policy });
    for (const [lang, words] of [["en", `within ${RETURN_DAYS} days`], ["si", `දින ${RETURN_DAYS}ක් ඇතුළත`]] as const) {
      expect(JSON.stringify(legalDocuments.terms[lang].sections)).toContain(words);
      expect(translations[lang].storeReturnsDesc).toContain(words);
      expect(translations[lang].productDeliveryInfo).toContain(words);
    }
  });

  it("give one delivery time on the terms and product pages, in both languages", () => {
    const { min, max } = DELIVERY_DAYS;
    for (const [lang, words] of [["en", `${min} to ${max} days`], ["si", `දින ${min}ත් ${max}ත් අතර`]] as const) {
      expect(JSON.stringify(legalDocuments.terms[lang].sections)).toContain(words);
      expect(translations[lang].productDeliveryInfo).toContain(words);
    }
  });
});

describe("page trails and articles", () => {
  it("numbers the trail and uses full addresses", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://brakmasra.com";
    expect(breadcrumbJsonLd([{ name: "Shop", path: "/shop" }, { name: "Tee", path: "/shop/tee" }]).itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: "https://brakmasra.com" },
      { "@type": "ListItem", position: 2, name: "Shop", item: "https://brakmasra.com/shop" },
      { "@type": "ListItem", position: 3, name: "Tee", item: "https://brakmasra.com/shop/tee" },
    ]);
  });

  it("describes a journal story", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://brakmasra.com";
    const [post] = journalPosts;
    expect(articleJsonLd(post)).toMatchObject({
      "@type": "BlogPosting",
      headline: post.copy.en.title,
      mainEntityOfPage: `https://brakmasra.com/blog/${post.slug}`,
      author: { name: "BRAKMASRA" },
    });
  });
});
