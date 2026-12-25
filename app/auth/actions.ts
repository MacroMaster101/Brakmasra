"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAuthWeakPasswordError } from "@supabase/supabase-js";
import { z } from "zod";

import { getAuthCallbackUrl, safeRedirectPath } from "@/lib/auth";
import { isRequestLimited, isServiceOutage, isSupabaseUnreachable } from "@/lib/auth-errors";
import { authDemoMode, authEnabled } from "@/lib/features";
import { requireNewPassword, succeeded, unusablePassword } from "@/lib/new-password";
import { parsePhoneInput } from "@/lib/phone-input";
import { rateLimit } from "@/lib/rate-limit";
import { clientAddress, clientLimit } from "@/lib/request";
import { RESET_CODE_LENGTH } from "@/lib/reset-code";
import { clearPasswordRecovery, grantPasswordRecovery, hasPasswordRecovery } from "@/lib/recovery-session";
import { getSupabaseServerClient } from "@/lib/supabase";
import { clearAuthCookies, createAuthClient } from "@/lib/supabase-auth";

export type AuthActionState = {
  message: string;
  status: "idle" | "error" | "success";
  /** Password reset and sign-up: the address the code was requested for. */
  email?: string;
  /** Password reset and sign-up: changes on every successful send, restarting the resend countdown. */
  sentAt?: number;
  /** Sign-up: the address already has an account, so no code was sent. */
  existing?: boolean;
};

const emailSchema = z.string().trim().email("Enter a valid email address.").max(254);
const codeSchema = z.string().trim().regex(new RegExp(`^[0-9]{${RESET_CODE_LENGTH}}$`), "Enter the 6-digit code from the email.");
const resetCodeSchema = z.object({ email: emailSchema, token: codeSchema });
const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(72, "Use 72 characters or fewer.");
// New passwords must also meet Supabase's "lowercase, uppercase, digits and
// symbols" rule; sign-in stays on the basic check so older passwords still work.
const newPasswordSchema = passwordSchema
  .regex(/[a-z]/, "Use upper and lowercase letters, a number, and a symbol.")
  .regex(/[A-Z]/, "Use upper and lowercase letters, a number, and a symbol.")
  .regex(/[0-9]/, "Use upper and lowercase letters, a number, and a symbol.")
  .regex(/[^A-Za-z0-9]/, "Use upper and lowercase letters, a number, and a symbol.");

const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

// Optional at signup: a blank number stores nothing, anything else must be valid.
const optionalPhoneSchema = z.object({ country: z.unknown(), number: z.unknown() }).transform((input, ctx) => {
  const result = parsePhoneInput(input.country, input.number);
  if (result.ok) return result.value;
  ctx.addIssue({ code: "custom", message: "Enter a valid mobile number for the selected country." });
  return z.NEVER;
});

const signupSchema = z.object({
  displayName: z.string().trim().min(2, "Enter your name.").max(80),
  email: emailSchema,
  phone: optionalPhoneSchema,
  password: newPasswordSchema,
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords do not match.",
  path: ["confirmPassword"],
});

const resetSchema = z.object({
  password: newPasswordSchema,
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords do not match.",
  path: ["confirmPassword"],
});

function firstIssue(result: { error: { issues: { message: string }[] } }) {
  return result.error.issues[0]?.message || "Check the form and try again.";
}

function subjectKeyOf(subject: string) {
  return createHash("sha256").update(subject.trim().toLowerCase()).digest("hex").slice(0, 24);
}

async function authRateLimit(scope: string, limit: number, windowMs: number, subject?: string) {
  const requestHeaders = await headers();
  const subjectKey = subject ? subjectKeyOf(subject) : "request";
  return rateLimit(
    `auth:${scope}:${clientAddress(requestHeaders)}:${subjectKey}`,
    subject ? limit : clientLimit(requestHeaders, limit),
    windowMs,
  );
}

/** One budget per address across every client, so guesses spread over many IPs still run out. */
function addressRateLimit(scope: string, limit: number, windowMs: number, email: string, options?: Parameters<typeof rateLimit>[3]) {
  return rateLimit(`auth:${scope}:${subjectKeyOf(email)}`, limit, windowMs, options);
}

function googleFailureUrl(returnTo: string, notice: string, next: string) {
  const destination = returnTo === "/signup" ? "/signup" : "/login";
  const params = new URLSearchParams({ notice });
  if (next !== "/") params.set("next", next);
  return `${destination}?${params.toString()}`;
}

export async function googleAuthAction(formData: FormData) {
  if (!authEnabled) redirect("/login");

  const next = safeRedirectPath(formData.get("next"));
  if (authDemoMode) redirect(next);

  const returnTo = formData.get("returnTo") === "/signup" ? "/signup" : "/login";
  const attempt = await authRateLimit("google", 12, 15 * 60_000);

  if (!attempt.allowed) {
    redirect(googleFailureUrl(returnTo, "google-rate-limited", next));
  }

  let providerUrl: string | null = null;

  try {
    const supabase = await createAuthClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: getAuthCallbackUrl(next),
      },
    });

    if (!error && data.url) providerUrl = data.url;
  } catch {
    // Provider errors are reported through the generic failure redirect below.
  }

  if (!providerUrl) {
    redirect(googleFailureUrl(returnTo, "google-unavailable", next));
  }

  redirect(providerUrl);
}

export async function loginAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!authEnabled) return { status: "error", message: "Member access is coming soon." };
  if (authDemoMode) redirect(safeRedirectPath(formData.get("next")));

  const attempt = await authRateLimit("login", 10, 15 * 60_000);
  if (!attempt.allowed) {
    return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
  }

  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  const accountAttempt = await authRateLimit("login-account", 8, 15 * 60_000, parsed.data.email);
  // Generous enough that strangers can't easily lock a member out of sign-in.
  if (!accountAttempt.allowed || !(await addressRateLimit("login-address", 30, 15 * 60_000, parsed.data.email)).allowed) {
    return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
  }

  try {
    const supabase = await createAuthClient();
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error && isServiceOutage(error)) {
      return { status: "error", message: "Sign in is unavailable right now. Please try again." };
    }
    if (error && isRequestLimited(error)) {
      return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
    }
    if (error) return { status: "error", message: "Email or password is incorrect." };
  } catch {
    return { status: "error", message: "Sign in is unavailable right now. Please try again." };
  }

  revalidatePath("/", "layout");
  redirect(safeRedirectPath(formData.get("next")));
}

function parseSignup(formData: FormData) {
  return signupSchema.safeParse({
    confirmPassword: formData.get("confirmPassword"),
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
    phone: { country: formData.get("phoneCountry"), number: formData.get("phone") },
  });
}

/** A password nobody knows, for an account whose real one isn't set yet. */
/**
 * Creates the unconfirmed account and emails its code; also used to send a new
 * code. The typed password is not stored here: whoever asks for the code has not
 * yet shown that the inbox is theirs.
 */
export async function signupAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!authEnabled) return { status: "error", message: "Member access is coming soon." };
  if (authDemoMode) redirect("/account?demo=1");

  const attempt = await authRateLimit("signup", 8, 60 * 60_000);
  if (!attempt.allowed) {
    return { status: "error", message: "Too many attempts. Wait before creating another account." };
  }

  const parsed = parseSignup(formData);
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  const accountAttempt = await authRateLimit("signup-account", 5, 60 * 60_000, parsed.data.email);
  if (!accountAttempt.allowed) {
    return { status: "error", message: "Too many attempts. Wait before creating another account." };
  }

  let signedIn = false;
  try {
    const supabase = await createAuthClient({ emailedCode: true });
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: unusablePassword(),
      options: {
        data: { display_name: parsed.data.displayName, ...parsed.data.phone },
      },
    });

    if (error && isSupabaseUnreachable(error)) {
      return { status: "error", message: "Account creation is unavailable right now. Please try again." };
    }
    // For a taken address Supabase sends nothing. Depending on the project's settings it answers with
    // this error, or with a stand-in user that has no identities. Saying so tells anyone who asks that
    // the address has an account. The owner chose that over a code that never comes; the limits above
    // keep it from being used to check many addresses.
    if (error ? error.code === "user_already_exists" : data.user?.identities?.length === 0) {
      return { status: "success", existing: true, email: parsed.data.email, message: "This email already has an account." };
    }
    if (error) {
      // Such as a failing mail service or the project's hourly email limit.
      console.error("Sign-up code could not be sent", { event: "signup_code_failed", code: error.code, status: error.status });
      return { status: "error", message: "We couldn't send your code. Wait a minute and try again." };
    }
    signedIn = Boolean(data.session);
    if (signedIn) {
      // Supabase is set to skip confirmation, so there is no code step to save the password in.
      const { error: passwordError } = await supabase.auth.updateUser({ password: parsed.data.password });
      if (passwordError) {
        await supabase.auth.signOut();
        return { status: "error", message: "Your password could not be saved. Reset it from the sign-in page." };
      }
    }
  } catch {
    return { status: "error", message: "Account creation is unavailable right now. Please try again." };
  }

  if (signedIn) {
    revalidatePath("/", "layout");
    redirect("/");
  }

  return {
    status: "success",
    message: "Your 6-digit code is on its way.",
    email: parsed.data.email,
    sentAt: Date.now(),
  };
}

/**
 * Confirms a new account. Anyone can start a sign-up for an address, so the
 * details are sent again with the code and replace whatever was stored before
 * the inbox was proven.
 */
export async function verifySignupCodeAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!authEnabled) return { status: "error", message: "Member access is coming soon." };
  if (authDemoMode) redirect("/account?demo=1");

  const attempt = await authRateLimit("signup-verify", 20, 15 * 60_000);
  if (!attempt.allowed) {
    return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
  }

  const code = codeSchema.safeParse(formData.get("token"));
  if (!code.success) return { status: "error", message: firstIssue(code) };
  const parsed = parseSignup(formData);
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  const { displayName, email, password, phone } = parsed.data;
  const accountAttempt = await authRateLimit("signup-verify-account", 5, 15 * 60_000, email);
  if (!accountAttempt.allowed || !(await addressRateLimit("signup-verify-address", 10, 15 * 60_000, email, { whenUnavailable: "deny" })).allowed) {
    return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
  }

  let destination = "/";
  try {
    const supabase = await createAuthClient();
    const { data: verified, error } = await supabase.auth.verifyOtp({ email, token: code.data, type: "signup" });
    if (error && isSupabaseUnreachable(error)) {
      return { status: "error", message: "Account creation is unavailable right now. Please try again." };
    }
    if (error && isRequestLimited(error)) {
      return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
    }
    if (error || !verified.user) return { status: "error", message: "That code is incorrect or has expired." };

    // From here the code is used up and the account is open, so every failure must leave it safe.
    let passwordSaved = false;
    try {
      const { error: passwordError } = await supabase.auth.updateUser({ password });
      passwordSaved = !passwordError || passwordError.code === "same_password";
    } catch {
      // Treated as not saved.
    }

    if (!passwordSaved) {
      if (!(await requireNewPassword(supabase, verified.user))) {
        return { status: "error", message: "Your password could not be saved. Reset it from the sign-in page." };
      }
      destination = "/reset-password";
    } else {
      // Ends any session opened with an earlier password.
      const endOthers = () => supabase.auth.signOut({ scope: "others" });
      if (!(await succeeded(endOthers)) && !(await succeeded(endOthers))) {
        console.error("Sign-up: other sessions could not be ended");
        await succeeded(() => supabase.auth.signOut({ scope: "global" }));
        return { status: "error", message: "Your account is ready. Sign in with your new password." };
      }
      // Replaces a name or number typed by whoever started the sign-up.
      const saveDetails = () => supabase.auth.updateUser({
        data: { display_name: displayName, phone: phone?.phone ?? null, phone_country: phone?.phone_country ?? null },
      });
      if (!(await succeeded(saveDetails)) && !(await succeeded(saveDetails))) {
        console.error("Sign-up: profile details could not be saved");
        // They can check and correct their details there.
        destination = "/account";
      }
    }
  } catch {
    return { status: "error", message: "Account creation is unavailable right now. Please try again." };
  }

  revalidatePath("/", "layout");
  redirect(destination);
}

export async function forgotPasswordAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!authEnabled) return { status: "error", message: "Member access is coming soon." };
  if (authDemoMode) return { status: "success", message: "Demo mode is using a local fake session." };

  const attempt = await authRateLimit("forgot", 5, 60 * 60_000);
  if (!attempt.allowed) {
    return { status: "error", message: "Too many requests. Wait before trying again." };
  }

  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  try {
    const supabase = await createAuthClient({ emailedCode: true });
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
      redirectTo: getAuthCallbackUrl("/reset-password"),
    });
    // Only failures that say nothing about the account are reported; any other
    // answer gets the generic reply below so the response never reveals one.
    if (error && isSupabaseUnreachable(error)) {
      return { status: "error", message: "Password reset is unavailable right now. Please try again." };
    }
    if (error && isRequestLimited(error)) {
      return { status: "error", message: "Too many requests. Wait before trying again." };
    }
    if (error) console.error("Password reset code could not be sent", { event: "reset_code_failed", code: error.code, status: error.status });
  } catch {
    // Keep the response identical whether an account exists or not.
  }

  // Same reply whether or not the account exists; the code step always opens.
  return {
    status: "success",
    message: "If an account exists for that email, a 6-digit code is on its way.",
    email: parsed.data,
    sentAt: Date.now(),
  };
}

export async function verifyResetCodeAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!authEnabled) return { status: "error", message: "Member access is coming soon." };
  if (authDemoMode) redirect("/account?demo=1");

  const attempt = await authRateLimit("reset-verify", 20, 15 * 60_000);
  if (!attempt.allowed) {
    return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
  }

  const parsed = resetCodeSchema.safeParse({
    email: formData.get("email"),
    token: formData.get("token"),
  });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  // A handful of guesses per address, well short of what a 6-digit code needs.
  const accountAttempt = await authRateLimit("reset-verify-account", 5, 15 * 60_000, parsed.data.email);
  if (!accountAttempt.allowed || !(await addressRateLimit("reset-verify-address", 10, 15 * 60_000, parsed.data.email, { whenUnavailable: "deny" })).allowed) {
    return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
  }

  try {
    const supabase = await createAuthClient();
    const { error } = await supabase.auth.verifyOtp({
      email: parsed.data.email,
      token: parsed.data.token,
      type: "recovery",
    });
    if (error && isSupabaseUnreachable(error)) {
      return { status: "error", message: "Password reset is unavailable right now. Please try again." };
    }
    if (error && isRequestLimited(error)) {
      return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
    }
    if (error) return { status: "error", message: "That code is incorrect or has expired." };
    const { data: verified } = await supabase.auth.getClaims();
    if (!verified?.claims || !(await grantPasswordRecovery(verified.claims))) {
      return { status: "error", message: "Password reset is unavailable right now. Please try again." };
    }
  } catch {
    return { status: "error", message: "Password reset is unavailable right now. Please try again." };
  }

  // The verified code signs the member in; the reset page sets the new password.
  revalidatePath("/", "layout");
  redirect("/reset-password");
}

export async function resetPasswordAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!authEnabled) return { status: "error", message: "Member access is coming soon." };
  if (authDemoMode) redirect("/account?demo=1");

  const attempt = await authRateLimit("reset", 6, 15 * 60_000);
  if (!attempt.allowed) {
    return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
  }

  const parsed = resetSchema.safeParse({
    confirmPassword: formData.get("confirmPassword"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { status: "error", message: firstIssue(parsed) };

  try {
    const supabase = await createAuthClient();
    const { data } = await supabase.auth.getClaims();
    if (!data?.claims || !(await hasPasswordRecovery(data.claims))) {
      return { status: "error", message: "Request a new reset code and try again." };
    }

    const { data: updated, error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (isAuthWeakPasswordError(error)) return { status: "error", message: "Use upper and lowercase letters, a number, and a symbol." };
    if (error?.code === "same_password") {
      return { status: "error", message: "Choose a password you haven't used for this account." };
    }
    if (error || !updated.user) return { status: "error", message: "Your password could not be updated. Request a new reset code and try again." };

    // An account made with Google has a password from now on. Recorded where only the
    // server can write, so changing it or deleting the account asks for it.
    const { app_metadata: metadata, id } = updated.user;
    if (metadata.password_set !== true) {
      const admin = getSupabaseServerClient();
      if (!admin || !await succeeded(() => admin.auth.admin.updateUserById(id, { app_metadata: { password_set: true } }))) {
        return { status: "error", message: "Your password was set, but your account could not be updated. Please try again." };
      }
    }
    await clearPasswordRecovery();
  } catch {
    return { status: "error", message: "Your password could not be updated. Please try again." };
  }

  revalidatePath("/", "layout");
  redirect("/account?password=updated");
}

export async function logoutAction() {
  if (!authEnabled) redirect("/login");
  if (authDemoMode) redirect("/");

  // Supabase keeps the session in this browser when it can't end it everywhere,
  // so the cookies are removed here whatever it answers.
  let everywhere = false;
  try {
    const supabase = await createAuthClient();
    everywhere = await succeeded(() => supabase.auth.signOut());
    if (!everywhere) {
      console.error("Sign-out: the account's sessions could not all be ended", { event: "sign_out_incomplete" });
      // Still tries to end this one session.
      await succeeded(() => supabase.auth.signOut({ scope: "local" }));
    }
  } catch {
    console.error("Sign-out: Supabase could not be asked", { event: "sign_out_incomplete" });
  }

  let here = true;
  try {
    await clearAuthCookies();
    await clearPasswordRecovery();
  } catch {
    here = false;
    console.error("Sign-out: this browser's cookies could not be cleared", { event: "sign_out_failed" });
  }
  revalidatePath("/", "layout");
  redirect(`/login?signedOut=${here ? (everywhere ? "1" : "here") : "failed"}`);
}
