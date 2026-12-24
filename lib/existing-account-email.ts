import "server-only";

import { getSiteUrl } from "@/lib/auth";
import { sendEmail } from "@/lib/send-email";

/**
 * Supabase sends no code when the address already has an account, and the page must not say so.
 * Only the owner of the inbox learns it, from this email.
 */
export function sendExistingAccountEmail(to: string) {
  const site = getSiteUrl();
  return sendEmail({
    to,
    subject: "You already have a BRAKMASRA account",
    text: [
      "Someone, probably you, tried to sign up at BRAKMASRA with this email address. It already has an account, so there is no code to enter.",
      `Sign in with Google or your password: ${site}/login`,
      `Forgot your password, or never set one? ${site}/forgot-password`,
      "ඔබට දැනටමත් BRAKMASRA ගිණුමක් ඇත. Google හරහා හෝ ඔබගේ මුරපදයෙන් පිවිසෙන්න.",
      "If this wasn't you, you can ignore this email. Your account has not changed.",
      "Need help? support@brakmasra.com",
    ].join("\n\n"),
  }, { label: "Existing account email", event: "existing_account_email_failed" });
}
