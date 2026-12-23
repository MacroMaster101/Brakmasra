import "server-only";

import { isServiceOutage } from "@/lib/auth-errors";
import { AVATAR_BUCKET, isOwnAvatarPath } from "@/lib/avatar";
import { isStaff, parseRole } from "@/lib/roles";
import { deleteStoredFiles } from "@/lib/storage-cleanup";
import type { getSupabaseServerClient } from "@/lib/supabase";

type Admin = NonNullable<ReturnType<typeof getSupabaseServerClient>>;

/**
 * Deletes one account for good, with its reviews and photo. The database keeps
 * its orders and unlinks them. Callers check who is asking; the role is read
 * again here, so nobody with staff tools is ever deleted.
 * Throws when there was no answer, because then it may have happened.
 */
export async function deleteAccount(admin: Admin, userId: string): Promise<"deleted" | "missing" | "staff" | "failed"> {
  const { data, error: readError } = await admin.auth.admin.getUserById(userId);
  if (readError) return readError.status === 404 ? "missing" : "failed";
  if (!data.user) return "missing";
  if (isStaff(parseRole(data.user.app_metadata?.role))) return "staff";

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error?.status === 404) return "missing";
  if (error && isServiceOutage(error)) throw new Error("The account service did not answer.");
  if (error) return "failed";

  // The daily job deletes a photo that could not be removed now.
  const photo = data.user.app_metadata?.avatar_path;
  if (isOwnAvatarPath(userId, photo)) await deleteStoredFiles(admin, AVATAR_BUCKET, [photo]);
  return "deleted";
}
