"use server";

import { createHash } from "node:crypto";
import { revalidatePath, updateTag } from "next/cache";
import { headers } from "next/headers";

import { firstIssue, formText } from "@/lib/account-validation";
import { authDemoMode, authEnabled } from "@/lib/features";
import { drawnAvatar } from "@/lib/avatar";
import { getCurrentMember, type Member } from "@/lib/member";
import { rateLimit } from "@/lib/rate-limit";
import { clientAddress } from "@/lib/request";
import { REVIEWS_TAG } from "@/lib/review-store";
import { ACCOUNT_PHOTO, reviewSchema, reviewSubjectSchema } from "@/lib/reviews";
import { getSupabaseServerClient } from "@/lib/supabase";

export type ReviewActionState = { status: "idle" | "error" | "success"; message: string };

const signInAgain: ReviewActionState = { status: "error", message: "Sign in again to continue." };
const demoSaved: ReviewActionState = { status: "success", message: "Preview mode. Changes are not saved." };
const tooManyAttempts: ReviewActionState = { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
const unavailable: ReviewActionState = { status: "error", message: "Your review could not be saved. Please try again." };
const notDeleted: ReviewActionState = { status: "error", message: "Your review could not be deleted. Please try again." };

async function withinLimit(member: Member) {
  const userKey = createHash("sha256").update(member.id).digest("hex").slice(0, 24);
  return (await rateLimit(`review:${clientAddress(await headers())}:${userKey}`, 10, 10 * 60_000)).allowed;
}

/** An edit leaves the public list until it is approved again, so the page's cached reviews expire too. */
function refresh() {
  updateTag(REVIEWS_TAG);
  revalidatePath("/");
  revalidatePath("/shop/[slug]", "page");
  revalidatePath("/admin/reviews");
}

/** Writes the member's one review of a product or of the shop, or replaces it. The account always comes from the session. */
export async function saveReviewAction(_previousState: ReviewActionState, formData: FormData): Promise<ReviewActionState> {
  const member = authEnabled ? await getCurrentMember() : null;
  if (!member) return signInAgain;
  if (authDemoMode) return demoSaved;

  const parsed = reviewSchema.safeParse({
    productId: formText(formData.get("productId")),
    rating: formText(formData.get("rating")),
    name: formText(formData.get("name")),
    avatar: formText(formData.get("avatar")),
    body: formText(formData.get("body")),
  });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };
  if (!(await withinLimit(member))) return tooManyAttempts;

  const supabase = getSupabaseServerClient();
  if (!supabase) return unavailable;
  const { productId, rating, name, avatar, body } = parsed.data;
  try {
    if (productId) {
      const { data: product, error: productError } = await supabase.from("products")
        .select("id").eq("id", productId).eq("status", "active").maybeSingle();
      if (productError) return unavailable;
      if (!product) return { status: "error", message: "This product is no longer in the shop." };
    }

    const { error } = await supabase.from("reviews").upsert({
      product_id: productId, user_id: member.id, author_name: name,
      // The account photo's address comes from the session, never from the form.
      avatar_url: avatar === ACCOUNT_PHOTO ? member.avatarUrl : drawnAvatar(avatar),
      rating, body, status: "pending", updated_at: new Date().toISOString(),
    }, { onConflict: "product_id,user_id" });
    if (error) {
      console.error("A review could not be saved", { code: error.code });
      return unavailable;
    }
    refresh();
    return { status: "success", message: "Thank you. Your review will appear here once we approve it." };
  } catch {
    return unavailable;
  }
}

export async function deleteOwnReviewAction(_previousState: ReviewActionState, formData: FormData): Promise<ReviewActionState> {
  const member = authEnabled ? await getCurrentMember() : null;
  if (!member) return signInAgain;
  if (authDemoMode) return demoSaved;

  const parsed = reviewSubjectSchema.safeParse({ productId: formText(formData.get("productId")) });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };
  if (!(await withinLimit(member))) return tooManyAttempts;

  const supabase = getSupabaseServerClient();
  if (!supabase) return notDeleted;
  try {
    const { productId } = parsed.data;
    const own = supabase.from("reviews").delete().eq("user_id", member.id);
    const { error } = await (productId ? own.eq("product_id", productId) : own.is("product_id", null));
    if (error) return notDeleted;
    refresh();
    return { status: "success", message: "Your review was deleted." };
  } catch {
    return notDeleted;
  }
}
