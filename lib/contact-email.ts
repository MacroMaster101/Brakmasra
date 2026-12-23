import "server-only";
import { site } from "@/data/site";
import type { ContactTopic } from "@/lib/contact-topics";

const RESEND_URL = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 8000;

export type ContactAlert = { name: string; email: string; topic: ContactTopic; message: string };

/**
 * Tells the support inbox about a saved contact message. The message is already
 * in the database, so a failed alert is logged and never reaches the visitor.
 * Stays off until EMAIL_PROVIDER_API_KEY and EMAIL_FROM are both set.
 */
export async function sendContactAlert(alert: ContactAlert, environment = process.env) {
  const key = environment.EMAIL_PROVIDER_API_KEY?.trim();
  const from = environment.EMAIL_FROM?.trim();
  if (!key || !from) return false;

  const name = alert.name.replace(/\s+/g, " ");
  try {
    const response = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      // Plain text only: what a visitor typed is never treated as HTML.
      body: JSON.stringify({
        from,
        to: [site.supportEmail],
        reply_to: alert.email,
        subject: `${alert.topic} from ${name}`,
        text: [
          "New message from the contact form on brakmasra.com",
          "",
          `Name: ${name}`,
          `Email: ${alert.email}`,
          `Topic: ${alert.topic}`,
          "",
          alert.message,
          "",
          "Reply to this email to answer the customer. A copy is in Control Room, Messages.",
        ].join("\n"),
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (response.ok) return true;
    console.error("Contact alert email was refused", { event: "contact_alert_failed", status: response.status });
  } catch {
    console.error("Contact alert email could not be sent", { event: "contact_alert_failed" });
  }
  return false;
}
