import type { Metadata } from "next";
import type { JournalPost } from "@/data/journal";
import type { Product } from "@/data/products";
import { site } from "@/data/site";
import { RETURN_DAYS } from "@/data/store-policy";
import { getSiteUrl } from "@/lib/auth";
import type { ReviewSummary } from "@/lib/reviews";

export const defaultTitle = `${site.name} ${site.tagline} | Graphic T-Shirts, Sri Lanka`;
// Google reads "brakmasra" as a misspelling of "brahmastra", so spell the name out as people type it.
const alternateNames = ["Brakmasra", "brakmasra.com"];
export const logoPath = "/images/logo.png";
const defaultImages = ["/opengraph-image"];

// Next.js replaces a parent's whole `openGraph`/`twitter` object when a page
// sets its own, so every page builds both from here to keep the shared fields.
export function socialMetadata(title: string, description: string, url?: string, images = defaultImages): Metadata {
  return {
    openGraph: { type: "website", siteName: site.name, locale: "en_US", title, description, images, ...(url ? { url } : {}) },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

type PageSeo = { title?: string; description?: string; path: string; images?: string[] };

/** Title, description, canonical URL and share cards for one public page. */
export function pageMetadata({ title, description = site.description, path, images }: PageSeo): Metadata {
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    ...socialMetadata(title ? `${title} | ${site.name}` : defaultTitle, description, path, images),
  };
}

/**
 * The return rule on the terms page. Who pays the courier is agreed per return, so it is left out.
 * Delivery details are left out too: Google needs a price, and the owner has not set one.
 */
function returnPolicy() {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "LK",
    returnPolicyCountry: "LK",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: RETURN_DAYS,
    merchantReturnLink: `${getSiteUrl()}/terms`,
  };
}

/** Organization and WebSite structured data for the home page. */
export function homeJsonLd(sameAs: string[]) {
  const url = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${url}/#organization`,
        name: site.name,
        alternateName: alternateNames,
        url,
        logo: `${url}${logoPath}`,
        description: site.description,
        email: site.supportEmail,
        contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: site.supportEmail, availableLanguage: ["English", "Sinhala"] },
        hasMerchantReturnPolicy: returnPolicy(),
        ...(sameAs.length ? { sameAs } : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${url}/#website`,
        name: site.name,
        alternateName: alternateNames,
        url,
        inLanguage: ["en", "si"],
        publisher: { "@id": `${url}/#organization` },
      },
    ],
  };
}

const REVIEWS_IN_LISTING = 10;

/** Product structured data. Ratings come only from approved customer reviews, never made up. */
export function productJsonLd(product: Product, reviews: ReviewSummary | null) {
  const siteUrl = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    image: product.images.map((src) => new URL(src, siteUrl).toString()),
    brand: { "@type": "Brand", name: site.name },
    ...(product.colors.length ? { color: product.colors.join("/") } : {}),
    ...(product.sizes.length ? { size: product.sizes } : {}),
    ...(product.fabric ? { material: product.fabric } : {}),
    offers: {
      "@type": "Offer",
      url: `${siteUrl}/shop/${product.slug}`,
      priceCurrency: product.currency,
      price: (product.price / 100).toFixed(2),
      availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", "@id": `${siteUrl}/#organization`, name: site.name },
      hasMerchantReturnPolicy: returnPolicy(),
    },
    ...(reviews && reviews.average !== null && reviews.count > 0 ? {
      aggregateRating: { "@type": "AggregateRating", ratingValue: reviews.average, reviewCount: reviews.count, bestRating: 5, worstRating: 1 },
      review: reviews.items.slice(0, REVIEWS_IN_LISTING).map((item) => ({
        "@type": "Review",
        author: { "@type": "Person", name: item.name },
        datePublished: item.date,
        reviewBody: item.body,
        reviewRating: { "@type": "Rating", ratingValue: item.rating, bestRating: 5, worstRating: 1 },
      })),
    } : {}),
  };
}

/** Where a page sits in the site, starting from the home page. */
export function breadcrumbJsonLd(trail: { name: string; path: string }[]) {
  const siteUrl = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "" }, ...trail].map(({ name, path }, index) => ({
      "@type": "ListItem", position: index + 1, name, item: `${siteUrl}${path}`,
    })),
  };
}

export function articleJsonLd(post: JournalPost) {
  const siteUrl = getSiteUrl();
  const publisher = { "@type": "Organization", "@id": `${siteUrl}/#organization`, name: site.name, url: siteUrl };
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.copy.en.title,
    description: post.copy.en.excerpt,
    image: [new URL(post.image, siteUrl).toString()],
    mainEntityOfPage: `${siteUrl}/blog/${post.slug}`,
    author: publisher,
    publisher,
  };
}
