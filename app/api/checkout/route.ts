import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { CheckoutQuoteError, checkoutSchema, type CheckoutQuote } from "@/lib/checkout-quote";
import { quoteCheckout } from "@/lib/checkout-quote-server";
import { authEnabled, commerceEnabled } from "@/lib/features";
import { getCurrentMember } from "@/lib/member";
import { paymentSettings } from "@/lib/payment-settings";
import { abandonCheckout, resumeCheckout, startCheckout, type CheckoutStart } from "@/lib/payments";
import { rateLimit } from "@/lib/rate-limit";
import { clientLimit, readJsonBody, requestKey, sameOrigin } from "@/lib/request";
import { getSupabaseServerClient } from "@/lib/supabase";

const startSchema = checkoutSchema.extend({
  /** Made by the browser for one attempt at one cart, so a repeat can't order twice. */
  key: z.uuid(),
  /** The browser's earlier attempt, whose held stock can go back. */
  replaces: z.uuid().optional(),
  email: z.union([z.literal(""), z.email().max(254)]).optional(),
});

function reply(status: number, body: { message: string; restart?: boolean } | { url: string; order: string }) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

function answer(started: CheckoutStart) {
  switch (started.kind) {
    case "redirect": return reply(200, { url: started.url, order: started.publicId });
    case "restart": return reply(409, { message: "That payment page has closed. Check your total and try again.", restart: true });
    case "busy": return reply(409, { message: "Your payment page is already opening. Wait a moment, then try again." });
    case "out_of_stock": return reply(409, { message: "Some items are unavailable or have insufficient stock. Update your cart.", restart: true });
    default: return reply(503, { message: "Checkout could not be started. Please try again.", restart: true });
  }
}

export async function POST(request: NextRequest) {
  if (!commerceEnabled) return reply(503, { message: "Ordering is coming soon." });
  if (!sameOrigin(request)) return reply(403, { message: "Invalid request origin." });
  if (Number(request.headers.get("content-length") || 0) > 16_384) return reply(413, { message: "Request too large." });
  if (!(await rateLimit(requestKey(request, "checkout"), clientLimit(request.headers, 12), 10 * 60_000)).allowed) {
    return reply(429, { message: "Too many checkout attempts. Please wait." });
  }

  const settings = paymentSettings();
  const db = getSupabaseServerClient();
  if (!settings || !db) return reply(503, { message: "Secure checkout is not configured yet." });

  const parsed = startSchema.safeParse(await readJsonBody(request, 16_384));
  if (!parsed.success) return reply(400, { message: "Your cart could not be validated." });
  const { key, replaces, email: typedEmail, ...cart } = parsed.data;
  const shippingMinor = settings.shippingMinor(cart.currency);
  if (shippingMinor === null) return reply(409, { message: "Delivery isn't available in this currency yet. Choose the other one." });

  // A signed-in member's order belongs to their account, whatever the form says.
  const member = authEnabled ? await getCurrentMember() : null;
  const email = member?.email || typedEmail;
  if (!email) return reply(400, { message: "Enter a valid email address." });

  const intent = { key, email, userId: member?.id ?? null, cart };
  const resumed = await resumeCheckout(db, settings.stripe, intent);
  if (resumed) return answer(resumed);

  if (replaces && replaces !== key) {
    await abandonCheckout(db, settings.stripe, replaces).catch(() => {
      console.error("Checkout: an earlier attempt could not be closed; it will expire by itself");
    });
  }

  let quote: CheckoutQuote;
  try {
    quote = await quoteCheckout(cart);
  } catch (error) {
    return reply(409, { message: error instanceof CheckoutQuoteError ? error.message : "Your cart could not be validated." });
  }

  return answer(await startCheckout(db, settings, { ...intent, quote, shippingMinor }));
}
