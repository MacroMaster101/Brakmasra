"use server";

import { revalidatePath, updateTag } from "next/cache";

import { audited, controlRoomLimit, viewerWith } from "@/app/admin/action-helpers";
import type { ControlRoomActionState } from "@/app/admin/actions";
import { deleteAccount } from "@/lib/account-deletion";
import { firstIssue, formText } from "@/lib/account-validation";
import { getAccountById } from "@/lib/control-room";
import { canDeleteAccount } from "@/lib/control-room-validation";
import { authDemoMode } from "@/lib/features";
import { REVIEWS_TAG } from "@/lib/review-store";
import { idSchema } from "@/lib/store-admin-validation";
import { getSupabaseServerClient } from "@/lib/supabase";

const notAvailable: ControlRoomActionState = { status: "error", message: "This action is not available." };
const demoSaved: ControlRoomActionState = { status: "success", message: "Preview mode. Changes are not saved." };
const tooManyAttempts: ControlRoomActionState = { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
const notConfigured: ControlRoomActionState = { status: "error", message: "Control Room data is not connected yet." };
const notAllowed: ControlRoomActionState = { status: "error", message: "Remove this person's team role before deleting the account." };
const notDeleted: ControlRoomActionState = { status: "error", message: "The account could not be deleted. Reload the page and check it." };

export async function deleteAccountAsAdminAction(_previousState: ControlRoomActionState, formData: FormData): Promise<ControlRoomActionState> {
  const viewer = await viewerWith("manage_accounts");
  if (!viewer) return notAvailable;
  if (authDemoMode) return demoSaved;

  const parsed = idSchema.safeParse({ id: formText(formData.get("id")) });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };
  if (!(await controlRoomLimit("account-delete", 20, 15 * 60_000, viewer.id)).allowed) return tooManyAttempts;

  const supabase = getSupabaseServerClient();
  if (!supabase) return notConfigured;
  const target = await getAccountById(parsed.data.id);
  if (!target) return notDeleted;
  if (!canDeleteAccount(viewer, target)) return notAllowed;

  try {
    // Only the id is recorded: the log should not keep the details of a deleted person.
    const result = await audited<ControlRoomActionState>(viewer, "account.delete", "account", target.id, {}, async () => {
      const outcome = await deleteAccount(supabase, target.id);
      if (outcome === "staff") return notAllowed;
      return outcome === "deleted" ? { status: "success", message: "Account deleted." } : notDeleted;
    });
    updateTag(REVIEWS_TAG);
    revalidatePath("/");
    revalidatePath("/shop/[slug]", "page");
    revalidatePath("/admin", "layout");
    return result;
  } catch {
    return notDeleted;
  }
}
