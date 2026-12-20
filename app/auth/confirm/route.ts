import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { safeRedirectPath } from "@/lib/auth";
import { authDemoMode, authEnabled } from "@/lib/features";
import { requireNewPassword } from "@/lib/new-password";
import { createAuthClient } from "@/lib/supabase-auth";
import { grantPasswordRecovery } from "@/lib/recovery-session";

// New accounts are confirmed only by a code on the sign-up page. A link would
// activate whatever password was set first, even one chosen by someone else.
const allowedOtpTypes = new Set<EmailOtpType>([
  "email_change",
  "invite",
  "recovery",
]);

export async function GET(request: NextRequest) {
  if (!authEnabled) return NextResponse.redirect(new URL("/login", request.url));
  if (authDemoMode) return NextResponse.redirect(new URL("/account?demo=1", request.url));

  const code = request.nextUrl.searchParams.get("code");
  const flowId = request.nextUrl.searchParams.get("sb_flow_id");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const rawType = request.nextUrl.searchParams.get("type");
  const next = safeRedirectPath(request.nextUrl.searchParams.get("next"));
  const destination = new URL(next, request.nextUrl.origin);

  try {
    const supabase = await createAuthClient();
    let error: Error | null = null;
    let verifiedRecovery = false;

    if (code) {
      const result = await supabase.auth.exchangeCodeForSession(
        code,
        flowId ? { flowId } : undefined,
      );
      error = result.error;
    } else if (tokenHash && rawType && allowedOtpTypes.has(rawType as EmailOtpType)) {
      const result = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: rawType as EmailOtpType,
      });
      error = result.error;
      verifiedRecovery = !error && rawType === "recovery";

      // Someone may have signed up with this address before it was invited, and
      // accepting would activate their password. The invited person sets a new one.
      if (!error && rawType === "invite") {
        if (!result.data.user || !(await requireNewPassword(supabase, result.data.user))) {
          throw new Error("The invited account could not be secured.");
        }
        return NextResponse.redirect(new URL("/reset-password", request.nextUrl.origin));
      }
    } else {
      error = new Error("Missing confirmation token.");
    }

    if (verifiedRecovery) {
      const { data } = await supabase.auth.getClaims();
      if (!data?.claims || !(await grantPasswordRecovery(data.claims))) {
        error = new Error("Recovery could not be verified.");
      }
    }
    if (!error) return NextResponse.redirect(destination);
  } catch {
    // Do not expose provider errors, authorization codes, or tokens.
  }

  return NextResponse.redirect(new URL("/login?notice=confirmation-failed", request.nextUrl.origin));
}
