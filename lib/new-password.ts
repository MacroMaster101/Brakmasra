import "server-only";

import { randomBytes } from "node:crypto";

import { grantPasswordRecovery } from "@/lib/recovery-session";
import { getSupabaseServerClient } from "@/lib/supabase";
import type { createAuthClient } from "@/lib/supabase-auth";

type AuthClient = Awaited<ReturnType<typeof createAuthClient>>;

/** A password nobody knows, strong enough for Supabase's password rules. */
export function unusablePassword() {
  return `${randomBytes(32).toString("base64url")}-aA1!`;
}

/** Supabase calls report most failures in their answer; some are thrown instead. */
export async function succeeded(call: () => Promise<{ error: unknown }>) {
  try {
    return !(await call()).error;
  } catch {
    return false;
  }
}

/**
 * For an account whose inbox was just proven, but whose password may have been
 * set by a stranger who signed up with the address first. Makes that password
 * unusable, ends every other session, and opens the page that sets a new one.
 * Supabase ends all sessions when the server changes a password, this one too,
 * so the member is signed in again with the replacement.
 * If any step fails it signs out everywhere and returns false.
 */
export async function requireNewPassword(supabase: AuthClient, user: { id: string; email?: string }) {
  const admin = getSupabaseServerClient();
  const { email, id } = user;
  const password = unusablePassword();
  const locked = admin !== null && email !== undefined
    && await succeeded(() => admin.auth.admin.updateUserById(id, { password }))
    && await succeeded(() => supabase.auth.signInWithPassword({ email, password }))
    && await succeeded(() => supabase.auth.signOut({ scope: "others" }));
  if (!locked) console.error("New account: the earlier password could not be replaced");
  try {
    const { data } = await supabase.auth.getClaims();
    if (locked && data?.claims && await grantPasswordRecovery(data.claims)) return true;
  } catch {
    // Signed out below, like every other failure.
  }
  await succeeded(() => supabase.auth.signOut({ scope: "global" }));
  return false;
}
