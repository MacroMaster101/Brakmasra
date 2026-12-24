import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { CheckoutQuoteError, checkoutSchema } from "@/lib/checkout-quote";
import { quoteCheckout } from "@/lib/checkout-quote-server";
import { authEnabled, commerceEnabled } from "@/lib/features";
import { getCurrentMember } from "@/lib/member";
import { heldCheckout } from "@/lib/payments";
import { rateLimit } from "@/lib/rate-limit";
import { clientLimit, readJsonBody, requestKey, sameOrigin } from "@/lib/request";
import { getSupabaseServerClient } from "@/lib/supabase";

const quoteSchema = checkoutSchema.extend({
  /** The browser's unfinished attempt, whose held stock is this buyer's own. */
  attempt: z.uuid().optional(),
  email: z.string().max(254).optional(),
  /** The earlier payment page has closed, so today's prices apply. */
  restart: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  if (!commerceEnabled) return NextResponse.json({ message: "Ordering is coming soon." }, { status: 503 });
  if (!sameOrigin(request)) return NextResponse.json({ message: "Invalid request origin." }, { status: 403 });
  if (!(await rateLimit(requestKey(request, "checkout-quote"), clientLimit(request.headers, 40), 10 * 60_000)).allowed) return NextResponse.json({ message: "Too many checkout attempts. Please wait." }, { status: 429 });
  const parsed = quoteSchema.safeParse(await readJsonBody(request, 16_384));
  if (!parsed.success) return NextResponse.json({ message: "Your cart could not be validated." }, { status: 400 });
  const { attempt, email, restart, ...cart } = parsed.data;
  try {
    const db = attempt ? getSupabaseServerClient() : null;
    let held: ReadonlyMap<string, number> | undefined;
    if (attempt && db) {
      const member = authEnabled ? await getCurrentMember() : null;
      const earlier = await heldCheckout(db, { key: attempt, email: member?.email || email || "", userId: member?.id ?? null, cart });
      // The same buyer and cart: they go back to that payment page, at its price.
      if (earlier?.quote && !restart) return NextResponse.json({ quote: earlier.quote }, { headers: { "Cache-Control": "no-store" } });
      held = earlier?.held;
    }
    return NextResponse.json({ quote: await quoteCheckout(cart, held) }, { headers: { "Cache-Control": "no-store" } });
  }
  catch (error) { return NextResponse.json({ message: error instanceof CheckoutQuoteError ? error.message : "Prices could not be checked. Please try again." }, { status: 409 }); }
}
