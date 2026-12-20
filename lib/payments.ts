import "server-only";

import { createHash } from "node:crypto";
import type { Stripe } from "stripe";

import { getSiteUrl } from "@/lib/auth";
import type { CheckoutInput, CheckoutQuote } from "@/lib/checkout-quote";
import type { PaymentSettings } from "@/lib/payment-settings";
import type { getSupabaseServerClient } from "@/lib/supabase";

type Admin = NonNullable<ReturnType<typeof getSupabaseServerClient>>;

const PROVIDER = "stripe";
// Stripe needs at least 30 minutes. Stock is held a little longer, so it is
// never back on sale while the payment page still works.
const HOLD_MINUTES = 40;
const SESSION_MARGIN_SECONDS = 5 * 60;

type StoredOrder = { id: string; publicId: string; status: string; sessionId: string | null; reservedUntil: number };

export type CheckoutStart =
  | { kind: "redirect"; url: string }
  /** This checkout can't continue; the browser should start again with a new key. */
  | { kind: "restart" }
  /** Another request with the same key is still working. */
  | { kind: "busy" }
  | { kind: "out_of_stock" }
  | { kind: "failed" };

/** Who is buying what. Prices are left out: the server sets them once, when the order is made. */
export type CheckoutIntent = { key: string; email: string; userId: string | null; cart: CheckoutInput };

/** The same buyer and cart always give the same text, so a key reused for something else is refused. */
function fingerprint({ email, userId, cart }: CheckoutIntent) {
  const lines = cart.lines.map(({ productId, size, color, quantity }) => JSON.stringify([productId, size, color, quantity])).sort();
  return createHash("sha256").update(JSON.stringify([email.toLowerCase(), userId, cart.currency, lines])).digest("hex");
}

// Opening Stripe's page takes a few seconds. After this, the request that began it has died.
const STALLED_MS = 60_000;

/**
 * Picks up an attempt that already exists, or returns null for a new one. Runs
 * before prices and stock are checked: the buyer's own hold may be the reason
 * an item looks sold out.
 */
export async function resumeCheckout(db: Admin, stripe: Stripe, intent: CheckoutIntent): Promise<CheckoutStart | null> {
  const { data, error } = await db.from("orders").select("id, status, checkout_hash, payment_session_id, created_at")
    .eq("checkout_key", intent.key).maybeSingle();
  if (error) return { kind: "failed" };
  if (!data) return null;
  if (data.status !== "pending" || data.checkout_hash !== fingerprint(intent)) return { kind: "restart" };
  if (!data.payment_session_id) {
    if (Date.now() - Date.parse(String(data.created_at)) < STALLED_MS) return { kind: "busy" };
    await db.rpc("checkout_release_unstarted", { p_order_id: data.id });
    return { kind: "restart" };
  }
  try {
    const session = await stripe.checkout.sessions.retrieve(String(data.payment_session_id));
    return session.status === "open" && session.url ? { kind: "redirect", url: session.url } : { kind: "restart" };
  } catch {
    return { kind: "failed" };
  }
}

export type CheckoutRequest = CheckoutIntent & { quote: CheckoutQuote; shippingMinor: number };

function sessionParams(order: StoredOrder, request: CheckoutRequest, countries: string[]): Stripe.Checkout.SessionCreateParams {
  const site = getSiteUrl();
  const currency = request.quote.currency.toLowerCase();
  return {
    mode: "payment",
    customer_email: request.email,
    client_reference_id: order.id,
    metadata: { order_id: order.id },
    payment_intent_data: { metadata: { order_id: order.id }, description: `BRAKMASRA ${order.publicId}` },
    line_items: request.quote.lines.map((line) => ({
      quantity: line.quantity,
      price_data: { currency, unit_amount: line.unitPriceMinor, product_data: { name: line.name } },
    })),
    shipping_address_collection: {
      allowed_countries: countries as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[],
    },
    shipping_options: [{
      shipping_rate_data: { type: "fixed_amount", display_name: "Delivery", fixed_amount: { amount: request.shippingMinor, currency } },
    }],
    phone_number_collection: { enabled: true },
    expires_at: order.reservedUntil - SESSION_MARGIN_SECONDS,
    success_url: `${site}/checkout/complete?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/checkout?cancelled=1`,
  };
}

/** Holds the stock, then opens Stripe's payment page. Call `resumeCheckout` first. */
export async function startCheckout(db: Admin, settings: PaymentSettings, request: CheckoutRequest): Promise<CheckoutStart> {
  const { data, error } = await db.rpc("checkout_create_order", {
    p_key: request.key,
    p_hash: fingerprint(request),
    p_user_id: request.userId,
    p_email: request.email,
    p_currency: request.quote.currency,
    p_provider: PROVIDER,
    p_shipping_minor: request.shippingMinor,
    p_hold_minutes: HOLD_MINUTES,
    p_lines: request.quote.lines.map(({ variantId, quantity, unitPriceMinor }) => ({ variantId, quantity, unitPriceMinor })),
  });
  if (error?.code === "P0001") return { kind: "out_of_stock" };
  if (error || !data) return { kind: "failed" };
  if (data.outcome === "key_reused") return { kind: "restart" };
  // A double click: the first request made this order and is opening its page.
  if (data.outcome !== "created") return { kind: "busy" };
  const order = data as StoredOrder;

  let session: Stripe.Checkout.Session;
  try {
    session = await settings.stripe.checkout.sessions.create(
      sessionParams(order, request, settings.shippingCountries),
      { idempotencyKey: `checkout-${order.id}` },
    );
  } catch (cause) {
    const failure = cause as { type?: string; code?: string };
    console.error("Checkout: the payment page could not be opened", { type: failure.type, code: failure.code });
    await db.rpc("checkout_release_unstarted", { p_order_id: order.id });
    return { kind: "failed" };
  }

  const attached = await db.rpc("checkout_attach_session", { p_order_id: order.id, p_session_id: session.id });
  if (attached.error || attached.data !== true || !session.url) {
    console.error("Checkout: the payment page could not be linked to its order", { code: attached.error?.code });
    // Nobody has the address of this page yet, so closing it is safe.
    await endSession(db, settings.stripe, session.id).catch(() => undefined);
    return { kind: "failed" };
  }
  return { kind: "redirect", url: session.url };
}

function shippingAddress(session: Stripe.Checkout.Session) {
  const details = session.collected_information?.shipping_details;
  if (!details) return null;
  const { address, name } = details;
  const fields = {
    name,
    phone: session.customer_details?.phone,
    line1: address.line1,
    line2: address.line2,
    city: address.city,
    district: address.state,
    postal_code: address.postal_code,
    country: address.country,
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => Boolean(value)));
}

const idOf = (value: string | { id: string } | null | undefined) => (typeof value === "string" ? value : value?.id ?? null);

/** Saves what Stripe says about a payment page. Returns the database's answer, or null when there was nothing to save. */
export async function applySession(db: Admin, eventId: string, session: Stripe.Checkout.Session, declined = false): Promise<string | null> {
  const kind = session.payment_status === "paid" ? "paid" : declined || session.status === "expired" ? "expired" : null;
  const orderId = session.metadata?.order_id;
  if (!kind || !orderId) return null;
  const { data, error } = await db.rpc("checkout_apply_payment", {
    p_provider: PROVIDER,
    p_event_id: eventId,
    p_kind: kind,
    p_order_id: orderId,
    p_session_id: session.id,
    p_amount_minor: session.amount_total,
    p_currency: session.currency,
    p_reference: idOf(session.payment_intent),
    p_shipping: shippingAddress(session),
  });
  if (error || typeof data !== "string") throw new Error("The payment could not be saved.");
  if (["unknown_order", "wrong_session", "amount_mismatch", "stock_unavailable"].includes(data)) {
    // Someone paid and the order can't simply be sent: a person must look.
    console.error("Payment needs a check", { event: "payment_needs_review", reason: data, order: orderId });
  }
  return data;
}

/** Closes a payment page that was not used and puts its stock back. */
async function endSession(db: Admin, stripe: Stripe, sessionId: string) {
  let session = await stripe.checkout.sessions.retrieve(sessionId);
  if (session.status === "open") session = await stripe.checkout.sessions.expire(sessionId);
  return applySession(db, `session:${sessionId}:${session.status}`, session);
}

/** The buyer changed their cart: frees what the earlier attempt was holding. The key is known only to their browser. */
export async function abandonCheckout(db: Admin, stripe: Stripe, key: string) {
  const { data } = await db.from("orders").select("id, payment_session_id")
    .eq("checkout_key", key).eq("status", "pending").maybeSingle();
  if (!data) return;
  if (data.payment_session_id) await endSession(db, stripe, String(data.payment_session_id));
  else await db.rpc("checkout_release_unstarted", { p_order_id: data.id });
}

/** Handles one verified Stripe message. Throws when Stripe should send it again. */
export async function handleStripeEvent(db: Admin, event: Stripe.Event): Promise<string> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.expired":
      return await applySession(db, event.id, event.data.object) ?? "ignored";
    // A slow payment method that was refused in the end: the stock goes back.
    case "checkout.session.async_payment_failed":
      return await applySession(db, event.id, event.data.object, true) ?? "ignored";
    case "charge.refunded": {
      const charge = event.data.object;
      const orderId = charge.metadata?.order_id;
      // A part refund leaves the order as it is; staff note it on the order.
      if (!charge.refunded || !orderId) return "ignored";
      const { data, error } = await db.rpc("checkout_apply_payment", {
        p_provider: PROVIDER,
        p_event_id: event.id,
        p_kind: "refunded",
        p_order_id: orderId,
        p_session_id: null,
        p_amount_minor: charge.amount_refunded,
        p_currency: charge.currency,
        p_reference: idOf(charge.payment_intent),
        p_shipping: null,
      });
      if (error || data === "not_paid_yet") throw new Error("The refund could not be saved yet.");
      return String(data);
    }
    default:
      return "ignored";
  }
}

/** Daily safety net for messages from Stripe that never arrived. Null when the orders could not be read. */
export async function reconcileCheckouts(db: Admin, stripe: Stripe | null) {
  const released = await db.rpc("checkout_release_unstarted", {});
  if (released.error) return null;
  let settled = Number(released.data) || 0;
  if (!stripe) return { settled, unresolved: 0 };

  const { data, error } = await db.from("orders").select("payment_session_id")
    .eq("status", "pending").eq("payment_provider", PROVIDER).not("payment_session_id", "is", null).is("payment_issue", null)
    .lt("reserved_until", new Date().toISOString()).order("reserved_until").limit(100);
  if (error || !data) return null;
  let unresolved = 0;
  for (const order of data) {
    try {
      if (await endSession(db, stripe, String(order.payment_session_id))) settled += 1;
      else unresolved += 1;
    } catch {
      unresolved += 1;
    }
  }
  return { settled, unresolved };
}

export type CheckoutResult = { state: "paid" | "waiting" | "cancelled" | "refunded"; publicId: string } | { state: "unknown" | "unavailable" };

/** What to tell a buyer who comes back from Stripe. Asks Stripe itself if the message hasn't arrived yet. */
export async function checkoutResult(db: Admin, stripe: Stripe | null, sessionId: string): Promise<CheckoutResult> {
  const read = () => db.from("orders").select("public_id, status").eq("payment_session_id", sessionId).maybeSingle();
  const first = await read();
  if (first.error) return { state: "unavailable" };
  if (!first.data) return { state: "unknown" };
  let data = first.data;
  if (data.status === "pending" && stripe) {
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.payment_status === "paid") {
        await applySession(db, `session:${sessionId}:paid`, session);
        const again = await read();
        if (again.error || !again.data) return { state: "unavailable" };
        data = again.data;
      }
    } catch {
      // Stripe's own message will still arrive; say that it is being confirmed.
    }
  }
  const publicId = String(data.public_id);
  if (data.status === "pending") return { state: "waiting", publicId };
  return { state: data.status === "cancelled" || data.status === "refunded" ? data.status : "paid", publicId };
}
