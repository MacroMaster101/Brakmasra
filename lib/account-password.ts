import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getAuthEnvironment } from "@/lib/auth";
import { isRequestLimited, isServiceOutage } from "@/lib/auth-errors";

/** Checks the current password on a throwaway client so the member's cookie session is untouched. */
export async function verifyCurrentPassword(email: string, password: string): Promise<"ok" | "wrong" | "outage"> {
  const { publishableKey, url } = getAuthEnvironment();
  const verifier = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data, error } = await verifier.auth.signInWithPassword({ email, password });
  if (error) return isServiceOutage(error) || isRequestLimited(error) ? "outage" : "wrong";

  if (data.session) {
    try {
      // Revokes only the session this check created.
      await verifier.auth.signOut({ scope: "local" });
    } catch {
      // The throwaway session expires on its own; the check itself succeeded.
    }
  }
  return "ok";
}
