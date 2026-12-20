import "server-only";

import { unstable_cache } from "next/cache";
import { cache } from "react";

import { products as starterProducts, type Product } from "@/data/products";
import { readAll } from "@/lib/read-all";
import { productFromRow, type ProductRow } from "@/lib/store-mapping";
import { getSupabaseServerClient } from "@/lib/supabase";

/** Cache tag for everything the storefront reads; Control Room saves expire it. */
export const CATALOG_TAG = "catalog";

export const PRODUCT_SELECT =
  "id, slug, name, description, currency, price_minor, alternate_price_minor, discount_kind, discount_value, fabric, care, category, badge, coming_soon, featured, si_description, si_fabric, si_care, position, status, created_at, updated_at, product_variants(id, sku, size, color, inventory, active), product_images(id, url, alt_text, position)";

type Ordered = { position?: unknown; created_at?: unknown; id: string };

/** The order the owner chose, then oldest first. The ID settles ties, so the order never changes by itself. */
export function byStorePosition(a: Ordered, b: Ordered) {
  return Number(a.position) - Number(b.position)
    || String(a.created_at).localeCompare(String(b.created_at))
    || a.id.localeCompare(b.id);
}

/**
 * Every active product from the database. Failures throw, so a failed read is never cached.
 */
async function loadActiveProducts(): Promise<Product[]> {
  const supabase = getSupabaseServerClient();
  if (!supabase) throw new Error("No database is configured.");
  const rows = await readAll<ProductRow & Ordered>((after, size) => {
    const query = supabase.from("products").select(PRODUCT_SELECT).eq("status", "active").order("id").limit(size);
    return after ? query.gt("id", after) : query;
  });
  return rows.sort(byStorePosition).map((row) => productFromRow(row, process.env.SUPABASE_URL));
}

const cachedActiveProducts = unstable_cache(loadActiveProducts, ["store-active-products", "tee-photos-worn-hanger", "all-pages"], {
  tags: [CATALOG_TAG],
  revalidate: 300,
});

/** `available` is false when the list could not be read, which is not the same as an empty shop. */
export type CatalogRead<T> = { available: boolean; items: T[] };

async function attempt<T>(what: string, read: () => Promise<T[]>): Promise<CatalogRead<T>> {
  try {
    return { available: true, items: await read() };
  } catch (error) {
    console.error(`The shop's ${what} could not be read`, { event: "catalog_unavailable", code: (error as { code?: string }).code });
    return { available: false, items: [] };
  }
}

/**
 * The starter collection is used only without a connected database. An empty
 * live catalogue stays empty: archived/deleted products must never reappear.
 * That check stays outside the cache, which a later build with a database may reuse.
 */
export const readCatalog = cache(() => attempt("products", async () => getSupabaseServerClient() ? cachedActiveProducts() : starterProducts));

/** For menus, search, and other extras that simply show less while products can't be read. */
export async function getCatalog(): Promise<Product[]> {
  return (await readCatalog()).items;
}

export type CatalogCollection = { slug: string; name: string; description: string; productIds: string[] };
type CollectionRow = { id: string; slug: string; name: string; description: string | null; collection_products: { product_id: string; position: number }[] };

const cachedCollections = unstable_cache(async (): Promise<CatalogCollection[]> => {
  const db = getSupabaseServerClient();
  if (!db) throw new Error("No database is configured.");
  const rows = await readAll<CollectionRow>((after, size) => {
    const query = db.from("collections").select("id, slug, name, description, collection_products(product_id, position)").eq("active", true).order("id").limit(size);
    return after ? query.gt("id", after) : query;
  });
  return rows
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map((row) => ({
      slug: row.slug,
      name: row.name,
      description: row.description ?? "",
      productIds: [...row.collection_products].sort((a, b) => a.position - b.position).map((item) => item.product_id),
    }));
}, ["store-active-collections", "all-pages"], { tags: [CATALOG_TAG], revalidate: 300 });

export const readCatalogCollections = cache(() => attempt("collections", async () => getSupabaseServerClient() ? cachedCollections() : []));

export async function getCatalogCollections(): Promise<CatalogCollection[]> {
  return (await readCatalogCollections()).items;
}
