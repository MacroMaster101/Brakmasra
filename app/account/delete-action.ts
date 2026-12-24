"use server";

import { createHash } from "node:crypto";
import { revalidatePath, updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import type { AccountActionState } from "@/app/account/actions";
import { verifyCurrentPassword } from "@/lib/account-password";
import { deleteAccount } from "@/lib/account-deletion";
import { deleteAccountSchema, firstIssue, formText, sameEmail } from "@/lib/account-validation";
import { authDemoMode, authEnabled } from "@/lib/features";
import { consumeDeletionCode, sendDeletionCode } from "@/lib/deletion-challenge";
import { getCurrentMember } from "@/lib/member";
import { rateLimit } from "@/lib/rate-limit";
import { clearPasswordRecovery } from "@/lib/recovery-session";
import { clientAddress } from "@/lib/request";
import { REVIEWS_TAG } from "@/lib/review-store";
import { isStaff } from "@/lib/roles";
import { getSupabaseServerClient } from "@/lib/supabase";
import { createAuthClient } from "@/lib/supabase-auth";

const closed: AccountActionState = { status: "error", message: "Member access is coming soon." };
const demoSaved: AccountActionState = { status: "success", message: "Preview mode. Changes are not saved." };
const signInAgain: AccountActionState = { status: "error", message: "Sign in again to continue." };
const tooManyAttempts: AccountActionState = { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
const hasRole: AccountActionState = { status: "error", message: "This account has a team role. Ask for the role to be removed first." };
const unavailable: AccountActionState = { status: "error", message: "Account deletion is unavailable right now. Please try again later." };
const notDeleted: AccountActionState = { status: "error", message: "Your account could not be deleted. Please try again." };

/** Deletes the signed-in member's own account. The account is never named in the form. */
export async function deleteAccountAction(_previousState: AccountActionState, formData: FormData): Promise<AccountActionState> {
  if (!authEnabled) return closed;
  const member = await getCurrentMember();
  if (!member) return signInAgain;
  if (authDemoMode) return demoSaved;
  if (isStaff(member.role)) return hasRole;

  const userKey = createHash("sha256").update(member.id).digest("hex").slice(0, 24);
  const attempt = await rateLimit(`account:delete:${clientAddress(await headers())}:${userKey}`, 8, 15 * 60_000);
  if (!attempt.allowed) return tooManyAttempts;

  const parsed = deleteAccountSchema.safeParse({
    currentPassword: formText(formData.get("currentPassword")),
    email: formText(formData.get("email")),
    code: formData.get("resend") === "1" ? "" : formText(formData.get("code")),
  });
  if (!parsed.success) {
    return { status: "error", message: firstIssue(parsed), codeRequired: parsed.error.issues.some((issue) => issue.path[0] === "code") };
  }

  const admin = getSupabaseServerClient();
  if (!admin) return notDeleted;
  try {
    // Which check applies comes from the account, never from the form.
    if (member.hasPassword) {
      if (!parsed.data.currentPassword) return { status: "error", message: "Enter your current password." };
      const check = await verifyCurrentPassword(member.email, parsed.data.currentPassword);
      if (check === "outage") return notDeleted;
      if (check === "wrong") return { status: "error", message: "Your current password is incorrect." };
    } else if (!sameEmail(parsed.data.email, member.email)) {
      return { status: "error", message: "Type the email address of this account." };
    } else if (!parsed.data.code) {
      // The address alone proves nothing: anyone at this browser can read it here.
      const sent = await sendDeletionCode(member);
      if (sent === "limited") return { status: "error", message: "Too many requests. Wait before trying again." };
      if (sent === "unavailable") return unavailable;
      return { status: "reauth", message: "We emailed you a 6-digit code to confirm it's you." };
    } else {
      const check = await consumeDeletionCode(member, parsed.data.code);
      if (check === "limited") return tooManyAttempts;
      if (check === "wrong") return { status: "error", message: "That code is incorrect or has expired.", codeRequired: true };
    }

    const outcome = await deleteAccount(admin, member.id);
    if (outcome === "staff") return hasRole;
    if (outcome === "failed") return notDeleted;
  } catch {
    return notDeleted;
  }

  try {
    // Clears the sign-in cookies; the sessions themselves went with the account.
    await (await createAuthClient()).auth.signOut({ scope: "local" });
    await clearPasswordRecovery();
  } catch {
    // The account is gone either way, so a leftover cookie signs nobody in.
  }
  updateTag(REVIEWS_TAG);
  revalidatePath("/", "layout");
  redirect("/login?accountDeleted=1");
}
