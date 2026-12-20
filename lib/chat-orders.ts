import "server-only";

import { whatsappLink } from "@/data/site";
import { paymentSettings } from "@/lib/payment-settings";

/** Orders go through WhatsApp only while card payment is not set up, and end by themselves once it is. */
export function chatOrders() {
  return Boolean(whatsappLink) && !paymentSettings();
}
