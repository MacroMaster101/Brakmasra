import { NextResponse, type NextRequest } from "next/server";
import type { Stripe } from "stripe";

import { handleStripeEvent } from "@/lib/payments";
import { stripeConnection } from "@/lib/payment-settings";
import { readTextBody } from "@/lib/request";
import { getSupabaseServerClient } from "@/lib/supabase";

const MAX_BYTES = 512 * 1024;

/**
 * Messages from Stripe about payments. Only a valid signature is trusted, so
 * there is no origin check or rate limit. Works in launch mode too: closing the
 * store must not lose a payment that is already under way. Any answer other
 * than 2xx makes Stripe send the message again later.
 */
export async function POST(request: NextRequest) {
  const connection = stripeConnection();
  const db = getSupabaseServerClient();
  if (!connection || !db) return NextResponse.json({ message: "Payments are not configured." }, { status: 503 });

  const signature = request.headers.get("stripe-signature");
  const body = signature ? await readTextBody(request, MAX_BYTES) : null;
  if (!signature || body === null) return NextResponse.json({ message: "Invalid message." }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = connection.stripe.webhooks.constructEvent(body, signature, connection.webhookSecret);
  } catch {
    return NextResponse.json({ message: "Invalid message." }, { status: 400 });
  }

  try {
    return NextResponse.json({ result: await handleStripeEvent(db, event) });
  } catch {
    console.error("A Stripe message could not be handled and will be sent again", { type: event.type, id: event.id });
    return NextResponse.json({ message: "Try again later." }, { status: 503 });
  }
}
