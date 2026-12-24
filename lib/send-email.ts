import "server-only";

const RESEND_URL = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 8000;

export type Email = { to: string; subject: string; text: string; html?: string; replyTo?: string };

/**
 * Sends one email, with a designed version when `html` is given. Stays off until EMAIL_PROVIDER_API_KEY and
 * EMAIL_FROM are both set. A failure is logged as `event`, without the address
 * or the text, and answers false.
 */
export async function sendEmail(email: Email, { label, event }: { label: string; event: string }, environment = process.env) {
  const key = environment.EMAIL_PROVIDER_API_KEY?.trim();
  const from = environment.EMAIL_FROM?.trim();
  if (!key || !from) return false;

  try {
    const response = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email.to], reply_to: email.replyTo, subject: email.subject, text: email.text, html: email.html }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (response.ok) return true;
    console.error(`${label} was refused`, { event, status: response.status });
  } catch {
    console.error(`${label} could not be sent`, { event });
  }
  return false;
}
