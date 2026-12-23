import { AVATAR_PICK_MAX_BYTES, AVATAR_SIZE, AVATAR_TYPES, AVATAR_UPLOAD_MAX_BYTES } from "@/lib/avatar";
import type { TextKey } from "@/lib/i18n";

// Browser only: prepares a chosen profile photo for uploadAvatarAction.

function toBlob(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.86));
}

/**
 * Crops the chosen photo to a centred square and shrinks it in the browser,
 * so large phone photos upload quickly. The server decodes and re-encodes it again.
 */
async function shrinkPhoto(file: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const side = Math.min(bitmap.width, bitmap.height);
    const size = Math.min(AVATAR_SIZE, side);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
    bitmap.close();
    // Older Safari can't write WebP and hands back a PNG; JPEG keeps that small.
    const webp = await toBlob(canvas, "image/webp");
    return webp?.type === "image/webp" ? webp : await toBlob(canvas, "image/jpeg");
  } catch {
    return null;
  }
}

/** The photo ready to upload, or the message that says why it can't be used. */
export async function preparePhoto(file: Blob): Promise<Blob | TextKey> {
  if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) return "accountPhotoErrorType";
  if (file.size > AVATAR_PICK_MAX_BYTES) return "accountPhotoErrorSize";
  const blob = await shrinkPhoto(file);
  return !blob || blob.size > AVATAR_UPLOAD_MAX_BYTES ? "accountPhotoErrorRead" : blob;
}

export function photoFormData(blob: Blob) {
  const data = new FormData();
  data.append("avatar", new File([blob], `avatar.${blob.type === "image/webp" ? "webp" : "jpg"}`, { type: blob.type }));
  return data;
}
