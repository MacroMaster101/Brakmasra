import "server-only";

import { getSiteUrl } from "@/lib/auth";
import { emailHtml } from "@/lib/email-html";
import { sendEmail } from "@/lib/send-email";

/**
 * Supabase sends no code when the address already has an account, and the page must not say so.
 * Only the owner of the inbox learns it, from this email.
 */
export function sendExistingAccountEmail(to: string) {
  const site = getSiteUrl();
  const heading = "You already have a BRAKMASRA account";
  const intro = "Someone, probably you, tried to sign up at BRAKMASRA with this email address. It already has an account, so there is no code to enter.";
  const sinhala = "ඔබට දැනටමත් BRAKMASRA ගිණුමක් ඇත. Google හරහා හෝ ඔබගේ මුරපදයෙන් පිවිසෙන්න.";
  const note = "If this wasn't you, you can ignore this email. Your account has not changed.";
  return sendEmail({
    to,
    subject: heading,
    text: [
      intro,
      `Sign in with Google or your password: ${site}/login`,
      `Forgot your password, or never set one? ${site}/forgot-password`,
      sinhala,
      note,
      "Need help? support@brakmasra.com",
    ].join("\n\n"),
    html: emailHtml({
      heading: "You already have an account",
      intro: `${intro} Sign in with Google or your password.`,
      button: { label: "Sign in", url: `${site}/login` },
      link: { before: "Forgot your password, or never set one?", label: "Reset it here", url: `${site}/forgot-password` },
      sinhala,
      note,
    }),
  }, { label: "Existing account email", event: "existing_account_email_failed" });
}
