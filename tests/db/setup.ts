import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import Stripe from "stripe";
import { vi } from "vitest";

// These tests write and delete rows, so they refuse to run against anything but
// the database on this computer. Start them with: npm run test:db
const url = process.env.SUPABASE_URL ?? "";
const database = process.env.DATABASE_URL ?? "";
for (const address of [url, database]) {
  // The database driver also takes a host from the query, and that one wins.
  const local = address && ["127.0.0.1", "localhost"].includes(new URL(address).hostname)
    && ![...new URL(address).searchParams.keys()].some((name) => /^host(addr)?$/i.test(name));
  if (!local) {
    throw new Error("These tests only run against the local test database. Use: npm run test:db");
  }
}

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn(), updateTag: vi.fn() }));

export const sql = postgres(database, { max: 8, onnotice: () => {} });
const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const service = createClient(url, process.env.SUPABASE_SECRET_KEY!, options);
export const anonymous = () => createClient(url, process.env.SUPABASE_PUBLISHABLE_KEY!, options);

type Session = {
  id: string; object: "checkout.session"; status: "open" | "complete" | "expired"; payment_status: "unpaid" | "paid"; url: string | null;
  amount_total: number; currency: string; metadata: Record<string, string>; payment_intent: string | null;
  customer_details: { phone: string } | null;
  collected_information: { shipping_details: { name: string; address: Record<string, string | null> } } | null;
};

/** A stand-in for Stripe on this computer: the few calls checkout makes, with Stripe's own rules for them. */
export async function fakeStripe() {
  const sessions = new Map<string, Session>();
  const byKey = new Map<string, { body: string; id: string }>();
  const state = { created: 0, down: false };

  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const reply = (status: number, value: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    if (state.down) return reply(500, { error: { type: "api_error", message: "down" } });
    const [, id, action] = /^\/v1\/checkout\/sessions(?:\/([^/?]+))?(?:\/(expire))?/.exec(request.url ?? "") ?? [];
    if (request.method === "POST" && !id) {
      const key = String(request.headers["idempotency-key"]);
      const seen = byKey.get(key);
      if (seen) {
        return seen.body === body ? reply(200, sessions.get(seen.id))
          : reply(400, { error: { type: "idempotency_error", message: "Key reused with other parameters" } });
      }
      const form = new URLSearchParams(body);
      const ends = Number(form.get("expires_at")) - Date.now() / 1000;
      if (ends < 30 * 60 - 5) return reply(400, { error: { type: "invalid_request_error", message: "expires_at too soon" } });
      let total = Number(form.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"));
      for (let line = 0; form.has(`line_items[${line}][quantity]`); line += 1) {
        total += Number(form.get(`line_items[${line}][quantity]`)) * Number(form.get(`line_items[${line}][price_data][unit_amount]`));
      }
      state.created += 1;
      const session: Session = {
        id: `cs_test_${crypto.randomUUID().replaceAll("-", "")}`, object: "checkout.session", status: "open", payment_status: "unpaid",
        url: "https://checkout.stripe.com/c/pay/test", amount_total: total, currency: String(form.get("line_items[0][price_data][currency]")),
        metadata: { order_id: String(form.get("metadata[order_id]")) }, payment_intent: null, customer_details: null, collected_information: null,
      };
      sessions.set(session.id, session);
      byKey.set(key, { body, id: session.id });
      return reply(200, session);
    }
    const session = sessions.get(id ?? "");
    if (!session) return reply(404, { error: { type: "invalid_request_error", code: "resource_missing" } });
    if (action === "expire") {
      if (session.status !== "open") return reply(400, { error: { type: "invalid_request_error", message: "not open" } });
      Object.assign(session, { status: "expired", url: null });
    }
    return reply(200, session);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    state,
    sessions,
    stripe: new Stripe("sk_test_local", { host: "127.0.0.1", port, protocol: "http", maxNetworkRetries: 0, telemetry: false }),
    /** What Stripe does when the buyer's card is accepted. */
    pay(id: string, changes: Partial<Session> = {}) {
      const session = sessions.get(id)!;
      Object.assign(session, {
        status: "complete", payment_status: "paid", url: null, payment_intent: `pi_${id.slice(8, 24)}`,
        customer_details: { phone: "+94770000000" },
        collected_information: { shipping_details: { name: "Test Buyer", address: { line1: "1 Test Road", line2: null, city: "Colombo", state: null, postal_code: "00100", country: "LK" } } },
        ...changes,
      });
      return session;
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** One product with one size, deleted with its orders by `cleanProducts`. */
export async function makeProduct(stock: number, price = 250_000) {
  const slug = `db-test-${crypto.randomUUID()}`;
  const [product] = await sql`INSERT INTO products (slug, name, description, currency, price_minor, care, status, position)
    VALUES (${slug}, 'DB Test Tee', 'A product made by the database tests.', 'LKR', ${price}, '{}', 'active', 9999) RETURNING id`;
  const [variant] = await sql`INSERT INTO product_variants (product_id, sku, size, color, inventory)
    VALUES (${product.id}, ${slug}, 'M', 'Black', ${stock}) RETURNING id`;
  return { productId: String(product.id), variantId: String(variant.id), slug };
}

export async function cleanProducts() {
  const products = sql`SELECT id FROM products WHERE slug LIKE 'db-test-%'`;
  const variants = sql`SELECT id FROM product_variants WHERE product_id IN (${products})`;
  const orders = await sql`SELECT DISTINCT order_id AS id FROM order_items WHERE variant_id IN (${variants})`;
  const ids = orders.map((order) => order.id as string);
  if (ids.length) {
    await sql`DELETE FROM payment_events WHERE order_id IN ${sql(ids)}`;
    await sql`DELETE FROM order_items WHERE order_id IN ${sql(ids)}`;
    await sql`DELETE FROM orders WHERE id IN ${sql(ids)}`;
  }
  await sql`DELETE FROM products WHERE slug LIKE 'db-test-%'`;
}

export async function makeUser(role?: string) {
  const email = `db-test-${crypto.randomUUID()}@example.com`;
  const { data, error } = await service.auth.admin.createUser({ email, email_confirm: true, app_metadata: role ? { role } : {} });
  if (error) throw error;
  return { id: data.user.id, email };
}

export async function cleanUsers() {
  await sql`DELETE FROM admin_audit_logs WHERE metadata->>'actor_email' LIKE 'db-test-%' OR metadata->>'target_email' LIKE 'db-test-%'`;
  await sql`DELETE FROM auth.users WHERE email LIKE 'db-test-%'`;
}
