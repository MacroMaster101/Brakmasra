"use server";

import { revalidatePath } from "next/cache";

import { audited, controlRoomLimit, refused, viewerWith } from "@/app/admin/action-helpers";
import { firstIssue, formText } from "@/lib/account-validation";
import { findAccountByEmail, getAccountById, type AccountSummary } from "@/lib/control-room";
import {
  canChangeRole,
  changeRoleSchema,
  findMemberSchema,
  messageStatusSchema,
  roleChoicesFor,
  roleFromChoice,
  type RoleChoice,
} from "@/lib/control-room-validation";
import { authDemoMode } from "@/lib/features";
import { idSchema } from "@/lib/store-admin-validation";
import { getSupabaseServerClient } from "@/lib/supabase";

export type FoundAccount = AccountSummary & { choices: RoleChoice[] };

export type ControlRoomActionState = {
  status: "idle" | "error" | "success";
  message: string;
  /** A product created with photos waiting, so the browser can upload them to it. */
  productId?: string;
  /** The account the team form is working on, with the roles the viewer may give it. */
  account?: FoundAccount;
};

// One reply for every access failure, so a probe learns nothing about roles.
const notAvailable: ControlRoomActionState = { status: "error", message: "This action is not available." };
const demoSaved: ControlRoomActionState = { status: "success", message: "Preview mode. Changes are not saved." };
const tooManyAttempts: ControlRoomActionState = { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
const notConfigured: ControlRoomActionState = { status: "error", message: "Control Room data is not connected yet." };
const messageNotSaved: ControlRoomActionState = { status: "error", message: "The message could not be updated. Please try again." };
const roleMoved = "Someone else just changed this person's role. Check it, then make your change again.";
const roleNotSaved: ControlRoomActionState = { status: "error", message: "The role could not be updated. Please try again." };

export async function updateMessageStatusAction(
  _previousState: ControlRoomActionState,
  formData: FormData,
): Promise<ControlRoomActionState> {
  const viewer = await viewerWith("view_messages");
  if (!viewer) return notAvailable;
  if (authDemoMode) return demoSaved;

  const parsed = messageStatusSchema.safeParse({ id: formText(formData.get("id")), status: formText(formData.get("status")) });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  const attempt = await controlRoomLimit("message-status", 60, 10 * 60_000, viewer.id);
  if (!attempt.allowed) return tooManyAttempts;

  const supabase = getSupabaseServerClient();
  if (!supabase) return notConfigured;

  const { id, status } = parsed.data;
  try {
    const { data: current, error: readError } = await supabase
      .from("contact_messages")
      .select("status")
      .eq("id", id)
      .maybeSingle();
    if (readError) return messageNotSaved;
    if (!current) return { status: "error", message: "That message no longer exists." };
    const previous = String(current.status);
    const saved: ControlRoomActionState = { status: "success", message: "Message status updated." };
    if (previous === status) return saved;

    const result = await audited(viewer, "message.status", "contact_message", id, { from: previous, to: status }, async () => {
      // Only from the status that was read, so the recorded "from" is always true.
      const { data, error } = await supabase.from("contact_messages")
        .update({ status }).eq("id", id).eq("status", previous).select("id").maybeSingle();
      if (error) return refused(error, messageNotSaved);
      return data ? saved : messageNotSaved;
    });
    revalidatePath("/admin/messages");
    revalidatePath("/admin");
    return result;
  } catch {
    return messageNotSaved;
  }
}

export async function findMemberAction(
  _previousState: ControlRoomActionState,
  formData: FormData,
): Promise<ControlRoomActionState> {
  const viewer = await viewerWith("manage_team");
  if (!viewer) return notAvailable;
  if (authDemoMode) return demoSaved;

  const parsed = findMemberSchema.safeParse({ email: formText(formData.get("email")) });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  const attempt = await controlRoomLimit("find-member", 30, 10 * 60_000, viewer.id);
  if (!attempt.allowed) return tooManyAttempts;
  if (!getSupabaseServerClient()) return notConfigured;

  const account = await findAccountByEmail(parsed.data.email);
  if (account === "error") return { status: "error", message: "Account lookup is unavailable right now. Please try again." };
  if (!account) return { status: "error", message: "No account with that email." };

  return {
    status: "success",
    message: "Account found.",
    account: { ...account, choices: roleChoicesFor(viewer, account) },
  };
}

export async function changeRoleAction(
  _previousState: ControlRoomActionState,
  formData: FormData,
): Promise<ControlRoomActionState> {
  // Everything is re-checked here; nothing about the viewer or target comes from the form but the ids.
  const viewer = await viewerWith("manage_team");
  if (!viewer) return notAvailable;
  if (authDemoMode) return demoSaved;

  const parsed = changeRoleSchema.safeParse({ userId: formText(formData.get("userId")), role: formText(formData.get("role")), currentRole: formText(formData.get("currentRole")) });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };
  if (parsed.data.userId === viewer.id) return { status: "error", message: "You can't change your own role." };

  const attempt = await controlRoomLimit("role-change", 20, 15 * 60_000, viewer.id);
  if (!attempt.allowed) return tooManyAttempts;

  const supabase = getSupabaseServerClient();
  if (!supabase) return notConfigured;

  const target = await getAccountById(parsed.data.userId);
  if (!target) return roleNotSaved;

  const requested = roleFromChoice(parsed.data.role);
  if (!canChangeRole(viewer, target, requested)) return { status: "error", message: "That role change is not allowed." };

  const account = (role: typeof requested): FoundAccount => {
    const next = { ...target, role };
    return { ...next, choices: roleChoicesFor(viewer, next) };
  };
  if (target.role !== roleFromChoice(parsed.data.currentRole)) {
    // Returning the account shows the form with the role as it is now.
    return { status: "error", message: roleMoved, account: account(target.role) };
  }
  if (target.role === requested) return { status: "success", message: "They already have that role.", account: account(requested) };

  // The checks above read two accounts at slightly different times. The database
  // locks both, checks again, and writes the role and its audit entry together.
  let outcome: string;
  try {
    const { data, error } = await supabase.rpc("admin_change_role", {
      p_actor: viewer.id,
      p_target: target.id,
      p_expected: target.role,
      p_role: requested,
    });
    if (error || !data) return roleNotSaved;
    outcome = String(data.outcome);
  } catch {
    return roleNotSaved;
  }
  if (outcome === "stale" || outcome === "same") {
    revalidatePath("/admin/team");
    return { status: "error", message: roleMoved };
  }
  if (outcome === "forbidden") return { status: "error", message: "That role change is not allowed." };
  if (outcome !== "changed") return roleNotSaved;

  revalidatePath("/admin/team");
  revalidatePath("/admin");
  return { status: "success", message: "Role updated. It applies on their next page load.", account: account(requested) };
}

export async function deleteMessageAction(
  _previousState: ControlRoomActionState,
  formData: FormData,
): Promise<ControlRoomActionState> {
  const viewer = await viewerWith("manage_messages");
  if (!viewer) return notAvailable;
  if (authDemoMode) return demoSaved;

  const parsed = idSchema.safeParse({ id: formText(formData.get("id")) });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  const attempt = await controlRoomLimit("message-delete", 60, 10 * 60_000, viewer.id);
  if (!attempt.allowed) return tooManyAttempts;

  const supabase = getSupabaseServerClient();
  if (!supabase) return notConfigured;

  const notDeleted: ControlRoomActionState = { status: "error", message: "The message could not be deleted. Please try again." };
  try {
    const result = await audited<ControlRoomActionState>(viewer, "message.delete", "contact_message", parsed.data.id, {}, async () => {
      const { error } = await supabase.from("contact_messages").delete().eq("id", parsed.data.id);
      return error ? refused(error, notDeleted) : { status: "success", message: "Message deleted." };
    });
    revalidatePath("/admin/messages");
    revalidatePath("/admin");
    return result;
  } catch {
    return notDeleted;
  }
}

export async function deleteSubscriberAction(
  _previousState: ControlRoomActionState,
  formData: FormData,
): Promise<ControlRoomActionState> {
  const viewer = await viewerWith("manage_newsletter");
  if (!viewer) return notAvailable;
  if (authDemoMode) return demoSaved;

  // From the list by ID, or by address when someone asks to be taken off.
  const email = formText(formData.get("email"));
  const parsed = email ? findMemberSchema.safeParse({ email }) : idSchema.safeParse({ id: formText(formData.get("id")) });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  const attempt = await controlRoomLimit("subscriber-delete", 60, 10 * 60_000, viewer.id);
  if (!attempt.allowed) return tooManyAttempts;

  const supabase = getSupabaseServerClient();
  if (!supabase) return notConfigured;

  const notRemoved: ControlRoomActionState = { status: "error", message: "The subscriber could not be removed. Please try again." };
  try {
    let id = "id" in parsed.data ? parsed.data.id : "";
    if ("email" in parsed.data) {
      const { data, error } = await supabase.from("newsletter_subscribers").select("id").eq("email", parsed.data.email).maybeSingle();
      if (error) return notRemoved;
      if (!data) return { status: "error", message: "That address is not on the list." };
      id = String(data.id);
    }
    // The address is not logged, so a removal really removes it.
    const result = await audited<ControlRoomActionState>(viewer, "subscriber.delete", "newsletter_subscriber", id, {}, async () => {
      const { error } = await supabase.from("newsletter_subscribers").delete().eq("id", id);
      return error ? refused(error, notRemoved) : { status: "success", message: "Subscriber removed." };
    });
    revalidatePath("/admin/subscribers");
    revalidatePath("/admin");
    return result;
  } catch {
    return notRemoved;
  }
}
