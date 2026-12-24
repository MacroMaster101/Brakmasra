import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import { RESET_CODE_LENGTH } from "@/lib/reset-code";

export const DELETION_CODE_TTL_SECONDS = 10 * 60;

/** Who the code is for. Changing the account's email makes an earlier code useless. */
export type DeletionSubject = { id: string; email: string };

export function newDeletionCode() {
  return String(randomInt(10 ** RESET_CODE_LENGTH)).padStart(RESET_CODE_LENGTH, "0");
}

function signature({ id, email }: DeletionSubject, code: string, expires: number, secret: string) {
  return createHmac("sha256", secret)
    .update("brakmasra-account-deletion-v1\0")
    .update(JSON.stringify([id, email.toLowerCase(), code, expires]))
    .digest("base64url");
}

/** Proof that this code was sent for deleting this account. It never contains the code itself. */
export function createDeletionProof(subject: DeletionSubject, code: string, secret: string | undefined, now = Date.now()) {
  if (!secret || secret.length < 32) return null;
  const expires = Math.floor(now / 1000) + DELETION_CODE_TTL_SECONDS;
  return `${expires}.${signature(subject, code, expires, secret)}`;
}

export function isDeletionCodeValid(proof: string | undefined, subject: DeletionSubject, code: string, secret: string | undefined, now = Date.now()) {
  const [, expiry, mac] = /^(\d{1,12})\.([\w-]{43})$/.exec(proof ?? "") ?? [];
  if (!expiry || !secret || secret.length < 32 || Number(expiry) <= Math.floor(now / 1000)) return false;
  return timingSafeEqual(Buffer.from(mac), Buffer.from(signature(subject, code, Number(expiry), secret)));
}
