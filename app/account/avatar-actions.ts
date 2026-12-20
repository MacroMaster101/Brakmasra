"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import sharp from "sharp";

import type { AccountActionState } from "@/app/account/actions";
import {
  AVATAR_BUCKET,
  AVATAR_SIZE,
  AVATAR_UPLOAD_MAX_BYTES,
  avatarPathFor,
  detectImageType,
} from "@/lib/avatar";
import { authDemoMode, authEnabled } from "@/lib/features";
import { getCurrentMember } from "@/lib/member";
import { rateLimit } from "@/lib/rate-limit";
import { clientAddress } from "@/lib/request";
import { deleteStoredFiles } from "@/lib/storage-cleanup";
import { getSupabaseServerClient } from "@/lib/supabase";

const closed: AccountActionState = { status: "error", message: "Member access is coming soon." };
const demoSaved: AccountActionState = { status: "success", message: "Preview mode. Changes are not saved." };
const signInAgain: AccountActionState = { status: "error", message: "Sign in again to continue." };
const tooManyAttempts: AccountActionState = { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
const unavailable: AccountActionState = { status: "error", message: "Profile photos are unavailable right now. Please try again." };

// Browsers and the CDN may show a deleted photo for this long, so keep it short.
const PHOTO_CACHE_SECONDS = "300";

type Admin = NonNullable<ReturnType<typeof getSupabaseServerClient>>;

async function photoRateLimit(userId: string) {
  const userKey = createHash("sha256").update(userId).digest("hex").slice(0, 24);
  return rateLimit(`account:avatar:${clientAddress(await headers())}:${userKey}`, 10, 10 * 60_000);
}

/**
 * Decodes the upload to pixels and writes a fresh square WebP. Only pixels
 * survive, so camera metadata (such as GPS) and anything hidden after the
 * image data are dropped. `rotate()` applies the camera's orientation first.
 */
async function sanitize(bytes: Uint8Array): Promise<Buffer | null> {
  try {
    return await sharp(bytes, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  }
}

/** Creates the public photo bucket the first time it is needed. */
async function ensureBucket(admin: Admin) {
  const { data } = await admin.storage.getBucket(AVATAR_BUCKET);
  if (data) return true;
  const { error } = await admin.storage.createBucket(AVATAR_BUCKET, {
    public: true,
    fileSizeLimit: AVATAR_UPLOAD_MAX_BYTES,
    allowedMimeTypes: ["image/webp"],
  });
  // Another request may have created it in the meantime.
  return !error || /exist/i.test(error.message);
}

/**
 * Points the account at `path` (null for no photo) and deletes the photo it
 * replaced. The database queues that exact file in the same step, so if the
 * delete fails here the daily job tries again. Returns false if nothing
 * changed, and throws when there was no answer, because then it may have.
 */
async function replacePhoto(admin: Admin, userId: string, path: string | null) {
  const { data: previous, error } = await admin.rpc("set_avatar_path", { p_user_id: userId, p_path: path });
  if (error && !error.code) throw new Error("The database did not answer.");
  if (error) return false;
  if (typeof previous === "string" && previous) await deleteStoredFiles(admin, AVATAR_BUCKET, [previous]);
  return true;
}

export async function uploadAvatarAction(
  _previousState: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  if (!authEnabled) return closed;
  // Ids always come from the verified session, never from the form.
  const member = await getCurrentMember();
  if (!member) return signInAgain;
  if (authDemoMode) return demoSaved;

  const attempt = await photoRateLimit(member.id);
  if (!attempt.allowed) return tooManyAttempts;

  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: "Choose a photo to upload." };
  if (file.size > AVATAR_UPLOAD_MAX_BYTES) return { status: "error", message: "That photo is too large. Try a smaller one." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!detectImageType(bytes)) return { status: "error", message: "Use a PNG, JPEG, or WebP image." };

  const photo = await sanitize(bytes);
  if (!photo) return { status: "error", message: "That image could not be processed. Try a different file." };

  const admin = getSupabaseServerClient();
  if (!admin) return unavailable;

  try {
    if (!(await ensureBucket(admin))) return unavailable;

    const path = avatarPathFor(member.id);
    const { error: uploadError } = await admin.storage
      .from(AVATAR_BUCKET)
      .upload(path, photo, { contentType: "image/webp", cacheControl: PHOTO_CACHE_SECONDS, upsert: false });
    if (uploadError) return unavailable;

    // app_metadata only changes on the server, so members can't point it elsewhere.
    if (!(await replacePhoto(admin, member.id, path))) {
      await deleteStoredFiles(admin, AVATAR_BUCKET, [path]);
      return unavailable;
    }
  } catch {
    // Any file left behind is found and deleted by the daily job.
    return unavailable;
  }

  revalidatePath("/", "layout");
  return { status: "success", message: "Profile photo updated." };
}

export async function removeAvatarAction(): Promise<AccountActionState> {
  if (!authEnabled) return closed;
  const member = await getCurrentMember();
  if (!member) return signInAgain;
  if (authDemoMode) return demoSaved;
  if (member.avatarSource !== "upload") return { status: "error", message: "There is no uploaded photo to remove." };

  const attempt = await photoRateLimit(member.id);
  if (!attempt.allowed) return tooManyAttempts;

  const admin = getSupabaseServerClient();
  if (!admin) return unavailable;

  try {
    if (!(await replacePhoto(admin, member.id, null))) return unavailable;
  } catch {
    return unavailable;
  }

  revalidatePath("/", "layout");
  return { status: "success", message: "Profile photo removed." };
}
