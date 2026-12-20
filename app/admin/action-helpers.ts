import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";

import { authEnabled } from "@/lib/features";
import { getCurrentMember, type Member } from "@/lib/member";
import { rateLimit } from "@/lib/rate-limit";
import { clientAddress } from "@/lib/request";
import { can, type Permission } from "@/lib/roles";
import { getSupabaseServerClient } from "@/lib/supabase";

// Shared checks for Control Room server actions. Kept out of the "use server"
// files so none of these helpers can be called from the browser.

/** The verified viewer, only if their server-side role grants `permission`. */
export async function viewerWith(permission: Permission): Promise<Member | null> {
  if (!authEnabled) return null;
  const member = await getCurrentMember();
  if (!member || !can(member.role, "control_room") || !can(member.role, permission)) return null;
  return member;
}

export async function controlRoomLimit(scope: string, limit: number, windowMs: number, viewerId: string) {
  const viewerKey = createHash("sha256").update(viewerId).digest("hex").slice(0, 24);
  return rateLimit(`control:${scope}:${clientAddress(await headers())}:${viewerKey}`, limit, windowMs);
}

type AuditUpdate = { entityId?: string; metadata?: Record<string, unknown> };

/**
 * Makes one change and records it. The entry is written before `work` runs, so
 * a change that can't be recorded is never made. It then becomes "done", or
 * "failed" when `work` returns an error. If `work` throws, nobody knows whether
 * the change went through, so the entry stays "started" for a person to check;
 * the Control Room's activity list marks those.
 *
 * Changes that are a single database function write their entry inside it instead.
 */
export async function audited<T extends { status: string; message: string }>(
  viewer: Pick<Member, "id" | "email">,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown>,
  work: (note: (update: AuditUpdate) => void) => Promise<T>,
): Promise<T | { status: "error"; message: string }> {
  const notRecorded = { status: "error" as const, message: "This change could not be recorded, so it was not made. Please try again." };
  const supabase = getSupabaseServerClient();
  if (!supabase) return notRecorded;

  // actor_id points at a legacy table, not auth users, so the actor goes in metadata.
  const entry = {
    entity_id: entityId,
    metadata: { actor_id: viewer.id, actor_email: viewer.email, ...metadata },
  };
  let logId: number;
  try {
    const { data, error } = await supabase
      .from("admin_audit_logs")
      .insert({ actor_id: null, action, entity_type: entityType, outcome: "started", ...entry })
      .select("id")
      .single();
    if (error || !data) throw new Error("not recorded");
    logId = Number(data.id);
  } catch {
    console.error(`Control Room audit entry could not be written for ${action}; nothing was changed`);
    return notRecorded;
  }

  let result: T;
  try {
    result = await work((update) => {
      if (update.entityId) entry.entity_id = update.entityId;
      if (update.metadata) Object.assign(entry.metadata, update.metadata);
    });
  } catch (error) {
    console.error(`Control Room change ${action} ended without an answer; audit entry ${logId} needs a check`);
    throw error;
  }

  try {
    const { error } = await supabase
      .from("admin_audit_logs")
      .update({ outcome: result.status === "success" ? "done" : "failed", ...entry })
      .eq("id", logId);
    if (error) throw new Error("not updated");
  } catch {
    console.error(`Control Room audit entry ${logId} for ${action} could not be completed`);
  }
  return result;
}

/** For a database error: refused changes return `reply`; no answer at all throws, so the entry stays open. */
export function refused<T>(error: { code?: string }, reply: T): T {
  if (!error.code) throw new Error("The database did not answer.");
  return reply;
}
