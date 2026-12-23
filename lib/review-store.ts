import "server-only";

import { unstable_cache } from "next/cache";

import { REVIEW_STATUSES, type ItemReview, type OwnReview, type PublicReview, type ReviewAbout, type ReviewFilter, type ReviewStatus, type ReviewSummary } from "@/lib/reviews";
import { getSupabaseServerClient } from "@/lib/supabase";

// `reviews` has RLS with no policies, so only the service role reads it.

/** Cache tag for approved reviews; approving, hiding, editing, or deleting one expires it. */
export const REVIEWS_TAG = "reviews";

export type AdminReview = {
  id: string;
  /** Null for a review of the shop itself. */
  product: { name: string; slug: string } | null;
  name: string;
  photo: string | null;
  rating: number;
  body: string;
  status: ReviewStatus;
  /** When the member last wrote it; approving sends it back to prove which text was read. */
  version: string;
};

const cachedReviews = unstable_cache(async (productId: string | null, limit: number): Promise<ReviewSummary> => {
  const supabase = getSupabaseServerClient();
  if (!supabase) throw new Error("No database is configured.");
  const { data, error } = await supabase.rpc("approved_reviews", { p_product_id: productId, p_limit: limit });
  // Failures throw, so a failed read is never cached.
  if (error || !data) throw Object.assign(new Error("Reviews could not be read."), { code: error?.code });
  const result = data as { count: number; average: number | null; stars: number[]; items: PublicReview[] };
  return { count: Number(result.count), average: result.average === null ? null : Number(result.average), stars: result.stars.map(Number), items: result.items };
}, ["approved-reviews"], { tags: [REVIEWS_TAG], revalidate: 300 });

const cachedItemReviews = unstable_cache(async (): Promise<ItemReview[]> => {
  const supabase = getSupabaseServerClient();
  if (!supabase) throw new Error("No database is configured.");
  const { data, error } = await supabase.rpc("latest_product_reviews");
  if (error || !data) throw Object.assign(new Error("Reviews could not be read."), { code: error?.code });
  return data as ItemReview[];
}, ["latest-item-reviews"], { tags: [REVIEWS_TAG], revalidate: 300 });

/** The newest item reviews for the home page; an extra, so it is simply left out when it can't be read. */
export async function getLatestItemReviews(): Promise<ItemReview[]> {
  if (!getSupabaseServerClient()) return [];
  try {
    return await cachedItemReviews();
  } catch (error) {
    console.error("Item reviews could not be read", { event: "reviews_unavailable", code: (error as { code?: string }).code });
    return [];
  }
}

/** Approved reviews of a product, or of the shop (null), with their real totals. Null when they could not be read. */
export async function getApprovedReviews(productId: string | null, limit = 50): Promise<ReviewSummary | null> {
  if (!getSupabaseServerClient()) return null;
  try {
    return await cachedReviews(productId, limit);
  } catch (error) {
    console.error("Reviews could not be read", { event: "reviews_unavailable", code: (error as { code?: string }).code });
    return null;
  }
}

/** Callers must pass the account ID from the verified session. Undefined means it could not be read. */
export async function getOwnReview(productId: string | null, userId: string): Promise<OwnReview | null | undefined> {
  const supabase = getSupabaseServerClient();
  if (!supabase) return undefined;
  try {
    const own = supabase.from("reviews").select("author_name, avatar_url, rating, body, status").eq("user_id", userId);
    const { data, error } = await (productId ? own.eq("product_id", productId) : own.is("product_id", null)).maybeSingle();
    if (error) return undefined;
    return data ? { name: data.author_name, photo: data.avatar_url, rating: data.rating, body: data.body, status: data.status as ReviewStatus } : null;
  } catch {
    return undefined;
  }
}

/** For the Control Room; callers must check the viewer's permission first. Null when it could not be read. */
export async function listReviews(filter: ReviewFilter, about: ReviewAbout = "all"): Promise<AdminReview[] | null> {
  const supabase = getSupabaseServerClient();
  if (!supabase) return null;
  try {
    let query = supabase.from("reviews")
      .select("id, author_name, avatar_url, rating, body, status, updated_at, products(name, slug)")
      // Whoever has waited longest comes first; the other lists show the newest first.
      .order("updated_at", { ascending: filter === "pending" }).limit(50);
    if (filter !== "all") query = query.eq("status", filter);
    if (about === "shop") query = query.is("product_id", null);
    if (about === "items") query = query.not("product_id", "is", null);
    const { data, error } = await query;
    if (error || !data) return null;
    return data.flatMap((row) => {
      const product = row.products as unknown as { name: string; slug: string } | null;
      if (!(REVIEW_STATUSES as readonly string[]).includes(row.status)) return [];
      return [{
        id: row.id,
        product: product && { name: product.name, slug: product.slug },
        name: row.author_name,
        photo: row.avatar_url,
        rating: row.rating,
        body: row.body,
        status: row.status as ReviewStatus,
        version: row.updated_at,
      }];
    });
  } catch {
    return null;
  }
}

export async function countWaitingReviews(): Promise<number | null> {
  const supabase = getSupabaseServerClient();
  if (!supabase) return null;
  try {
    const { count, error } = await supabase.from("reviews").select("id", { count: "exact", head: true }).eq("status", "pending");
    return error ? null : count;
  } catch {
    return null;
  }
}
