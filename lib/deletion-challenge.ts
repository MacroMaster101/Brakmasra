import "server-only";

import { createHash } from "node:crypto";
import { cookies } from "next/headers";

import { createDeletionProof, DELETION_CODE_TTL_SECONDS, isDeletionCodeValid, newDeletionCode, type DeletionSubject } from "@/lib/deletion-code";
import { emailHtml } from "@/lib/email-html";
import { rateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/send-email";

// Members who only use Google have no password to ask for, so deleting the
// account needs a code from its inbox. A password-reset or sign-in code does
// not work here, and this code works nowhere else.

const COOKIE = "brakmasra_delete";
const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/" };
const digest = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 24);

/** Emails a new code and remembers it in this browser. An earlier code stops working. */
export async function sendDeletionCode(subject: DeletionSubject): Promise<"sent" | "limited" | "unavailable"> {
  const budget = await rateLimit(`account:delete-send:${digest(subject.id)}`, 5, 60 * 60_000);
  if (!budget.allowed) return "limited";
  const code = newDeletionCode();
  const proof = createDeletionProof(subject, code, process.env.RECOVERY_SIGNING_SECRET);
  if (!proof) return "unavailable";
  const sent = await sendEmail({
    to: subject.email,
    subject: "Confirm deleting your BRAKMASRA account",
    text: [
      `Your code to delete your BRAKMASRA account is ${code}`,
      "",
      `It works once, for ${DELETION_CODE_TTL_SECONDS / 60} minutes. Deleting an account can't be undone.`,
      "If you didn't ask for this, don't share the code. Your account is not deleted. Sign out on any device you don't have with you.",
      "",
      `ඔබේ BRAKMASRA ගිණුම මකා දැමීමේ කේතය ${code} වේ. ඔබ මෙය ඉල්ලුවේ නැත්නම්, කේතය කිසිවෙකු සමඟ බෙදා නොගන්න.`,
    ].join("\n"),
    html: emailHtml({
      heading: "Delete your account",
      intro: "Enter this code on your account page to delete your BRAKMASRA account. This can't be undone.",
      code: { label: "Your BRAKMASRA deletion code", value: code },
      sinhala: "ඔබේ BRAKMASRA ගිණුම මකා දැමීමේ කේතය ඉහත දැක්වේ. ඔබ මෙය ඉල්ලුවේ නැත්නම්, කේතය කිසිවෙකු සමඟ බෙදා නොගන්න.",
      note: `The code works once, for ${DELETION_CODE_TTL_SECONDS / 60} minutes. If you didn't ask for this, don't share it. Your account is not deleted. Sign out on any device you don't have with you.`,
    }),
  }, { label: "Account deletion code", event: "deletion_code_failed" });
  if (!sent) return "unavailable";
  (await cookies()).set(COOKIE, proof, { ...options, maxAge: DELETION_CODE_TTL_SECONDS });
  return "sent";
}

/** Checks a typed code and uses it up. Refuses when guesses or used codes can't be counted. */
export async function consumeDeletionCode(subject: DeletionSubject, code: string): Promise<"ok" | "wrong" | "limited"> {
  const guesses = await rateLimit(`account:delete-code:${digest(subject.id)}`, 5, 15 * 60_000, { whenUnavailable: "deny" });
  if (!guesses.allowed) return "limited";
  const proof = (await cookies()).get(COOKIE)?.value;
  if (!isDeletionCodeValid(proof, subject, code, process.env.RECOVERY_SIGNING_SECRET)) return "wrong";
  const firstUse = await rateLimit(`account:delete-used:${digest(proof!)}`, 1, DELETION_CODE_TTL_SECONDS * 1000, { whenUnavailable: "deny" });
  (await cookies()).set(COOKIE, "", { ...options, maxAge: 0 });
  return firstUse.allowed ? "ok" : "wrong";
}
