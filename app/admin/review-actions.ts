"use server";

import { revalidatePath, updateTag } from "next/cache";

import type { ControlRoomActionState } from "@/app/admin/actions";
import { audited, controlRoomLimit, refused, viewerWith } from "@/app/admin/action-helpers";
import { firstIssue, formText } from "@/lib/account-validation";
import { authDemoMode } from "@/lib/features";
import { REVIEWS_TAG } from "@/lib/review-store";
import { reviewStatusSchema } from "@/lib/reviews";
import { idSchema } from "@/lib/store-admin-validation";
import { getSupabaseServerClient } from "@/lib/supabase";

const notAvailable: ControlRoomActionState = { status: "error", message: "This action is not available." };
const demoSaved: ControlRoomActionState = { status: "success", message: "Preview mode. Changes are not saved." };
const tooManyAttempts: ControlRoomActionState = { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
const notConfigured: ControlRoomActionState = { status: "error", message: "Control Room data is not connected yet." };
const missing: ControlRoomActionState = { status: "error", message: "That review no longer exists." };
const changed: ControlRoomActionState = { status: "error", message: "This review changed since you opened it. Reload the page and read it again." };
const notSaved: ControlRoomActionState = { status: "error", message: "The review could not be updated. Please try again." };
const notDeleted: ControlRoomActionState = { status: "error", message: "The review could not be deleted. Please try again." };

function refresh() {
  updateTag(REVIEWS_TAG);
  revalidatePath("/");
  revalidatePath("/shop/[slug]", "page");
  revalidatePath("/admin", "layout");
}

function productSlug(row: { products: unknown }) {
  return (row.products as { slug?: string } | null)?.slug ?? "shop";
}

export async function updateReviewStatusAction(_previousState: ControlRoomActionState, formData: FormData): Promise<ControlRoomActionState> {
  const viewer = await viewerWith("moderate_reviews");
  if (!viewer) return notAvailable;
  if (authDemoMode) return demoSaved;

  const parsed = reviewStatusSchema.safeParse({
    id: formText(formData.get("id")), status: formText(formData.get("status")), version: formText(formData.get("version")),
  });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };
  if (!(await controlRoomLimit("review-status", 60, 10 * 60_000, viewer.id)).allowed) return tooManyAttempts;

  const supabase = getSupabaseServerClient();
  if (!supabase) return notConfigured;
  const { id, status, version } = parsed.data;
  try {
    const { data: current, error: readError } = await supabase.from("reviews")
      .select("status, products(slug)").eq("id", id).maybeSingle();
    if (readError) return notSaved;
    if (!current) return missing;
    const previous = String(current.status);
    const saved: ControlRoomActionState = {
      status: "success", message: status === "approved" ? "Review published." : "Review hidden.",
    };

    const result = await audited(viewer, "review.status", "review", id, { from: previous, to: status, slug: productSlug(current) }, async () => {
      // Only the exact text the moderator was shown, and only from the status that was read.
      const { data, error } = await supabase.from("reviews")
        .update({ status }).eq("id", id).eq("status", previous).eq("updated_at", version).select("id").maybeSingle();
      if (error) return refused(error, notSaved);
      return data ? saved : changed;
    });
    refresh();
    return result;
  } catch {
    return notSaved;
  }
}

export async function deleteReviewAction(_previousState: ControlRoomActionState, formData: FormData): Promise<ControlRoomActionState> {
  const viewer = await viewerWith("manage_reviews");
  if (!viewer) return notAvailable;
  if (authDemoMode) return demoSaved;

  const parsed = idSchema.safeParse({ id: formText(formData.get("id")) });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };
  if (!(await controlRoomLimit("review-delete", 60, 10 * 60_000, viewer.id)).allowed) return tooManyAttempts;

  const supabase = getSupabaseServerClient();
  if (!supabase) return notConfigured;
  try {
    const { data: current, error: readError } = await supabase.from("reviews")
      .select("products(slug)").eq("id", parsed.data.id).maybeSingle();
    if (readError) return notDeleted;
    if (!current) return missing;
    const result = await audited<ControlRoomActionState>(viewer, "review.delete", "review", parsed.data.id, { slug: productSlug(current) }, async () => {
      const { error } = await supabase.from("reviews").delete().eq("id", parsed.data.id);
      return error ? refused(error, notDeleted) : { status: "success", message: "Review deleted." };
    });
    refresh();
    return result;
  } catch {
    return notDeleted;
  }
}
