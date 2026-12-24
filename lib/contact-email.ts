import "server-only";
import { site } from "@/data/site";
import type { ContactTopic } from "@/lib/contact-topics";
import { sendEmail } from "@/lib/send-email";

export type ContactAlert = { name: string; email: string; topic: ContactTopic; message: string };

/**
 * Tells the support inbox about a saved contact message. The message is already
 * in the database, so a failed alert is logged and never reaches the visitor.
 */
export async function sendContactAlert(alert: ContactAlert, environment = process.env) {
  const name = alert.name.replace(/\s+/g, " ");
  // Plain text only: what a visitor typed is never treated as HTML.
  return sendEmail({
    to: site.supportEmail,
    replyTo: alert.email,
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
  }, { label: "Contact alert email", event: "contact_alert_failed" }, environment);
}
