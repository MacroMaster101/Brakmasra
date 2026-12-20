import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { anonymous, cleanProducts, cleanUsers, fakeStripe, makeProduct, makeUser, service, sql } from "./setup";
import type { CheckoutQuote } from "@/lib/checkout-quote";
import { getMemberOrders } from "@/lib/orders";
import type { PaymentSettings } from "@/lib/payment-settings";
import { abandonCheckout, checkoutResult, handleStripeEvent, reconcileCheckouts, resumeCheckout, startCheckout, type CheckoutRequest } from "@/lib/payments";

let shop: Awaited<ReturnType<typeof fakeStripe>>;
let settings: PaymentSettings;
const errors = vi.spyOn(console, "error").mockImplementation(() => {});

type Made = Awaited<ReturnType<typeof makeProduct>>;
const stock = async (product: Made) => (await sql`SELECT inventory FROM product_variants WHERE id = ${product.variantId}`)[0].inventory as number;
const orderOf = async (key: string) => (await sql`SELECT * FROM orders WHERE checkout_key = ${key}`)[0];

function request(product: Made, changes: Partial<CheckoutRequest> = {}, quantity = 1): CheckoutRequest {
  const quote: CheckoutQuote = {
    currency: "LKR", subtotalMinor: 250_000 * quantity,
    lines: [{ variantId: product.variantId, name: "DB Test Tee", quantity, unitPriceMinor: 250_000, totalMinor: 250_000 * quantity }],
  };
  return {
    key: crypto.randomUUID(), email: "buyer@example.com", userId: null, shippingMinor: 35_000, quote,
    cart: { currency: "LKR", lines: [{ productId: product.productId, size: "M", color: "Black", quantity }] }, ...changes,
  };
}
const eventOf = (type: string, object: unknown, id = `evt_${crypto.randomUUID()}`) => ({ id, type, data: { object } }) as Parameters<typeof handleStripeEvent>[1];
async function open(product: Made, changes: Partial<CheckoutRequest> = {}, quantity = 1) {
  const buyer = request(product, changes, quantity);
  expect(await startCheckout(service, settings, buyer)).toMatchObject({ kind: "redirect" });
  return { buyer, sessionId: String((await orderOf(buyer.key)).payment_session_id) };
}

beforeAll(async () => {
  await cleanProducts();
  shop = await fakeStripe();
  settings = { stripe: shop.stripe, webhookSecret: "whsec_test", shippingCountries: ["LK"], shippingMinor: () => 35_000 };
});
afterAll(async () => { await cleanProducts(); await cleanUsers(); await shop.close(); await sql.end(); });

describe("checkout", () => {
  it("holds the stock, then marks the order paid once, however often Stripe says so", async () => {
    const product = await makeProduct(3);
    const { buyer, sessionId } = await open(product, {}, 2);
    expect(await stock(product)).toBe(1);

    const session = shop.pay(sessionId);
    const event = eventOf("checkout.session.completed", session);
    expect(await Promise.all([handleStripeEvent(service, event), handleStripeEvent(service, event)])).toEqual(expect.arrayContaining(["paid", "duplicate"]));
    expect(await handleStripeEvent(service, eventOf("checkout.session.async_payment_succeeded", session))).toBe("already");

    const order = await orderOf(buyer.key);
    expect(order).toMatchObject({ status: "paid", total_minor: 535_000, shipping_minor: 35_000, payment_issue: null, payment_reference: session.payment_intent });
    expect(order.shipping_address).toMatchObject({ name: "Test Buyer", city: "Colombo", country: "LK" });
    expect(await stock(product)).toBe(1);
  });

  it("makes one order and one payment page for a double click and a retry", async () => {
    const product = await makeProduct(5);
    const buyer = request(product);
    const before = shop.state.created;
    const answers = await Promise.all([startCheckout(service, settings, buyer), startCheckout(service, settings, buyer)]);
    expect(answers.map(({ kind }) => kind).sort()).toEqual(["busy", "redirect"]);
    expect(await resumeCheckout(service, shop.stripe, buyer)).toMatchObject({ kind: "redirect" });
    expect(shop.state.created - before).toBe(1);
    expect(await stock(product)).toBe(4);
    expect((await sql`SELECT count(*)::int AS n FROM orders WHERE checkout_key = ${buyer.key}`)[0].n).toBe(1);
  });

  it("sells the last item once to two buyers at the same moment", async () => {
    const product = await makeProduct(1);
    const answers = await Promise.all(Array.from({ length: 6 }, () => startCheckout(service, settings, request(product))));
    expect(answers.filter(({ kind }) => kind === "redirect")).toHaveLength(1);
    expect(answers.filter(({ kind }) => kind === "out_of_stock")).toHaveLength(5);
    expect(await stock(product)).toBe(0);
  });

  it("refuses a key reused for another cart or buyer", async () => {
    const product = await makeProduct(5);
    const { buyer } = await open(product);
    expect(await resumeCheckout(service, shop.stripe, { ...buyer, email: "someone-else@example.com" })).toEqual({ kind: "restart" });
    expect(await startCheckout(service, settings, { ...buyer, cart: { ...buyer.cart, lines: [{ ...buyer.cart.lines[0], quantity: 2 }] } })).toEqual({ kind: "restart" });
    expect(await stock(product)).toBe(4);
  });

  it("gives the stock back once when a payment page expires", async () => {
    const product = await makeProduct(2);
    const { buyer, sessionId } = await open(product);
    const session = await shop.stripe.checkout.sessions.expire(sessionId);
    expect(await handleStripeEvent(service, eventOf("checkout.session.expired", session))).toBe("released");
    expect(await handleStripeEvent(service, eventOf("checkout.session.expired", session))).toBe("already");
    expect(await stock(product)).toBe(2);
    expect((await orderOf(buyer.key)).status).toBe("cancelled");
    expect(await resumeCheckout(service, shop.stripe, buyer)).toEqual({ kind: "restart" });
  });

  it("gives the stock back when a slow payment is refused, but not while it is still waiting", async () => {
    const product = await makeProduct(2);
    const { sessionId } = await open(product);
    const session = shop.pay(sessionId, { payment_status: "unpaid" });
    expect(await handleStripeEvent(service, eventOf("checkout.session.completed", session))).toBe("ignored");
    expect(await stock(product)).toBe(1);
    expect(await handleStripeEvent(service, eventOf("checkout.session.async_payment_failed", session))).toBe("released");
    expect(await stock(product)).toBe(2);
  });

  it("gives the stock back when Stripe cannot be reached or the cart changes", async () => {
    const product = await makeProduct(2);
    shop.state.down = true;
    const failed = request(product);
    expect(await startCheckout(service, settings, failed)).toEqual({ kind: "failed" });
    shop.state.down = false;
    expect(await stock(product)).toBe(2);

    const { buyer, sessionId } = await open(product);
    await abandonCheckout(service, shop.stripe, buyer.key);
    expect(shop.sessions.get(sessionId)?.status).toBe("expired");
    expect(await stock(product)).toBe(2);
  });

  it("flags a payment that arrives after the item was sold to someone else, and a wrong amount", async () => {
    const product = await makeProduct(1);
    const late = await open(product);
    await handleStripeEvent(service, eventOf("checkout.session.expired", { ...shop.sessions.get(late.sessionId), status: "expired" }));
    await open(product);
    expect(await handleStripeEvent(service, eventOf("checkout.session.completed", shop.pay(late.sessionId)))).toBe("stock_unavailable");
    expect(await orderOf(late.buyer.key)).toMatchObject({ status: "paid", payment_issue: "stock_unavailable" });
    expect(await stock(product)).toBe(0);

    const other = await makeProduct(1);
    const wrong = await open(other);
    expect(await handleStripeEvent(service, eventOf("checkout.session.completed", shop.pay(wrong.sessionId, { amount_total: 100 })))).toBe("amount_mismatch");
    expect(await orderOf(wrong.buyer.key)).toMatchObject({ status: "pending", payment_issue: "amount_mismatch" });
    expect(errors).toHaveBeenCalledWith("Payment needs a check", expect.objectContaining({ reason: "amount_mismatch" }));
  });

  it("records a full refund, and asks Stripe to repeat one that arrives before its payment", async () => {
    const product = await makeProduct(1);
    const { buyer, sessionId } = await open(product);
    const order = await orderOf(buyer.key);
    const refund = eventOf("charge.refunded", { refunded: true, metadata: { order_id: order.id }, amount_refunded: 285_000, currency: "lkr", payment_intent: "pi_x" });
    await expect(handleStripeEvent(service, refund)).rejects.toThrow();
    await handleStripeEvent(service, eventOf("checkout.session.completed", shop.pay(sessionId)));
    expect(await handleStripeEvent(service, refund)).toBe("refunded");
    expect((await orderOf(buyer.key)).status).toBe("refunded");
  });

  it("settles payments whose messages were lost", async () => {
    const product = await makeProduct(3);
    const paid = await open(product);
    const unused = await open(product);
    const crashed = request(product);
    await service.rpc("checkout_create_order", {
      p_key: crashed.key, p_hash: "x", p_user_id: null, p_email: crashed.email, p_currency: "LKR", p_provider: "stripe",
      p_shipping_minor: 0, p_hold_minutes: 40, p_lines: crashed.quote.lines,
    });
    expect(await stock(product)).toBe(0);
    shop.pay(paid.sessionId);
    // The buyer comes back before Stripe's message does.
    expect(await checkoutResult(service, shop.stripe, paid.sessionId)).toMatchObject({ state: "paid" });
    expect(await checkoutResult(service, shop.stripe, "cs_test_none")).toEqual({ state: "unknown" });

    await sql`UPDATE orders SET reserved_until = now() - interval '1 minute' WHERE checkout_key IN ${sql([unused.buyer.key, crashed.key])}`;
    expect(await reconcileCheckouts(service, shop.stripe)).toMatchObject({ settled: 2, unresolved: 0 });
    expect(await stock(product)).toBe(2);
    expect((await orderOf(crashed.key)).status).toBe("cancelled");
  });

  it("accepts only messages signed with the webhook secret", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_local_test");
    const { POST } = await import("@/app/api/webhooks/stripe/route");
    const product = await makeProduct(1);
    const { buyer, sessionId } = await open(product);
    const payload = JSON.stringify({ ...eventOf("checkout.session.completed", shop.pay(sessionId)), object: "event" });
    const send = (signature: string) => POST(new NextRequest("http://localhost:3000/api/webhooks/stripe", { method: "POST", body: payload, headers: { "stripe-signature": signature } }));
    const sign = (secret: string) => shop.stripe.webhooks.generateTestHeaderString({ payload, secret });
    expect((await send(sign("whsec_someone_else"))).status).toBe(400);
    expect((await orderOf(buyer.key)).status).toBe("pending");
    expect((await send(sign("whsec_local_test"))).status).toBe(200);
    expect((await orderOf(buyer.key)).status).toBe("paid");
    vi.unstubAllEnvs();
  });

  it("keeps these functions and tables closed to visitors", async () => {
    const visitor = anonymous();
    expect((await visitor.rpc("checkout_release_unstarted", {})).error).toBeTruthy();
    expect((await visitor.rpc("checkout_attach_session", { p_order_id: crypto.randomUUID(), p_session_id: "x" })).error).toBeTruthy();
    expect((await visitor.from("payment_events").select("event_id")).error).toBeTruthy();
    expect((await visitor.from("orders").select("id")).data ?? []).toEqual([]);
  });
});

describe("a member's orders", () => {
  it("follow the account through an email change and never reach the address's next owner", async () => {
    const product = await makeProduct(2);
    const first = await makeUser();
    const { buyer } = await open(product, { userId: first.id, email: first.email });
    const { public_id: publicId } = await orderOf(buyer.key);

    await service.auth.admin.updateUserById(first.id, { email: `db-test-moved-${crypto.randomUUID()}@example.com`, email_confirm: true });
    const { data: next } = await service.auth.admin.createUser({ email: first.email, email_confirm: true });
    expect((await getMemberOrders(first.id))?.map((order) => order.publicId)).toEqual([publicId]);
    expect(await getMemberOrders(next.user!.id)).toEqual([]);
    await expect(sql`UPDATE orders SET customer_user_id = ${next.user!.id} WHERE checkout_key = ${buyer.key}`).rejects.toThrow(/another account/);
  });
});
