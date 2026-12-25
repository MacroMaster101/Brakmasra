import { alternatePrices, salePriceMinor } from "@/lib/product-pricing";
import { compareOptions, optionKey } from "@/lib/product-options";
import { teeGallery, type Product, type ProductCategory } from "@/data/products";

// Turns database rows into the storefront's Product shape. Pure, so it is tested
// without a database.

export const PRODUCT_IMAGE_BUCKET = "product-images";

export type VariantRow = { size: string | null; color: string | null; inventory: number | null; active: boolean | null };
export type ImageRow = { url: string; alt_text: string | null; position: number | null };
export type ProductRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  currency: string;
  price_minor: number;
  alternate_price_minor?: number | null;
  discount_kind?: string | null;
  discount_value?: number | null;
  fabric: string | null;
  care: unknown;
  category: string | null;
  badge: string | null;
  coming_soon: boolean | null;
  featured: boolean | null;
  si_description: string | null;
  si_fabric: string | null;
  si_care: unknown;
  product_variants?: VariantRow[] | null;
  product_images?: ImageRow[] | null;
};

const BADGES = ["NEW", "LIMITED", "BEST SELLER", "SALE"] as const;

function strings(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "") : [];
}

function unique(values: (string | null)[]) {
  return [...new Set(values.filter((value): value is string => Boolean(value && value.trim())))];
}

/**
 * Only photos this site stores are shown: files shipped in /images, or the
 * product photo bucket in this project's Supabase storage.
 */
export function isAllowedProductImage(url: string, supabaseUrl: string | undefined) {
  if (url.startsWith("/images/") && !url.includes("..")) return true;
  if (!supabaseUrl) return false;
  try {
    const origin = new URL(supabaseUrl).origin;
    const parsed = new URL(url);
    return parsed.origin === origin && parsed.pathname.startsWith(`/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/`);
  } catch {
    return false;
  }
}

/** Remote photos are already resized WebP; Next only optimizes files it serves. */
export function isRemoteImage(src: string) {
  return /^https?:\/\//.test(src);
}

// The plain front each bundled tee photo pairs with. The artwork itself is on the back.
const TEE_FRONTS: Record<string, "black" | "white"> = {
  "caged-freedom-tee": "black",
  "look-for-the-light-tee": "white",
  "silent-faith-tee": "black",
  "paradise-lost-tee": "white",
  "vigorous-archangel-tee": "white",
  "naga-guard-tee": "white",
  "intoxicated-medusa-tee": "black",
  "ruthless-tee": "black",
  "eternal-watcher-tee": "black",
};
// This upload shows Caged Freedom's back artwork on the chest, so the right photo replaces it.
const MISPRINTED_PHOTO = "/product-images/32149a77-c59f-4ee3-a45d-931fdd3ea0f0/1793514376227-3cc81426.webp";

/** Back first, then the front shown on hover, then the merchant's own photos of both sides. Photos that staff arranged are left as they are. */
function teePhotos(slug: string, images: string[]): string[] {
  const front = TEE_FRONTS[slug];
  if (!front || !images[0]) return images;
  const gallery = teeGallery(slug, front);
  const [back] = gallery;
  if (images[0] !== back && !images[0].endsWith(MISPRINTED_PHOTO)) return images;
  // The first hanger picture had a different print, so the merchant's photo takes its place.
  return [...new Set([...gallery, ...images.filter((url) => !url.endsWith(MISPRINTED_PHOTO) && url !== `/images/products/${slug}.webp`)])];
}

export function productFromRow(row: ProductRow, supabaseUrl: string | undefined): Product {
  const variants = (row.product_variants ?? []).filter((variant) => variant.active !== false).sort(compareOptions);
  const images = [...(row.product_images ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((image) => image.url)
    .filter((url) => isAllowedProductImage(url, supabaseUrl));
  const siDescription = row.si_description?.trim();
  const badge = BADGES.find((value) => value === row.badge);

  const price = salePriceMinor(row.price_minor, row.discount_kind, row.discount_value);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    price,
    ...alternatePrices(row.price_minor, price, row.currency, row.alternate_price_minor, row.discount_kind ?? undefined, row.discount_value ?? undefined),
    compareAtPrice: price < row.price_minor ? row.price_minor : undefined,
    currency: row.currency.trim().toUpperCase(),
    images: teePhotos(row.slug, images),
    sizes: unique(variants.map((variant) => variant.size)),
    colors: unique(variants.map((variant) => variant.color)),
    fabric: row.fabric ?? "",
    care: strings(row.care),
    stock: variants.reduce((total, variant) => total + Math.max(0, variant.inventory ?? 0), 0),
    variantStock: Object.fromEntries(variants.map((variant) => [optionKey(variant.size ?? "", variant.color ?? ""), Math.max(0, variant.inventory ?? 0)])),
    category: row.category === "Apparel" || row.category === "Headwear" ? (row.category as ProductCategory) : undefined,
    badge: price < row.price_minor ? "SALE" : badge,
    preview: row.coming_soon === true,
    featured: row.featured === true,
    si: siDescription
      ? { description: siDescription, fabric: row.si_fabric?.trim() || row.fabric || "", care: strings(row.si_care) }
      : undefined,
  };
}
