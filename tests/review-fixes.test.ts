import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ db: vi.fn(), commerce: true, member: vi.fn(), quote: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: mocks.db }));
vi.mock("@/lib/features", () => ({ authEnabled: true, get commerceEnabled() { return mocks.commerce; } }));
vi.mock("@/lib/member", () => ({ getCurrentMember: mocks.member }));
vi.mock("@/lib/checkout-quote-server", () => ({ quoteCheckout: mocks.quote }));

import { POST as checkout } from "@/app/api/checkout/route";
import { POST as newsletter } from "@/app/api/newsletter/route";
import { POST as webhook } from "@/app/api/webhooks/stripe/route";
import { withoutPurchased } from "@/lib/cart";
import { attemptBody, checkoutAttempt, currentAttempt, forgetAttempt, readAttempt, rememberOrder } from "@/lib/checkout-attempt";
import { nextOrderStatuses } from "@/lib/order-status";
import { parseShippingCountries, parseShippingFee, paymentSettings } from "@/lib/payment-settings";
import { rateLimit } from "@/lib/rate-limit";
import { readAll } from "@/lib/read-all";
import { clientLimit } from "@/lib/request";
import { deleteStoredFiles } from "@/lib/storage-cleanup";
// @ts-expect-error A plain script without types.
import { exposedPorts, loopbackPorts } from "../scripts/docker-loopback.mjs";

const logged = vi.spyOn(console, "error");
const post = (path: string, body: unknown, origin = "http://localhost:3000") => new NextRequest(`http://localhost:3000${path}`, {
  method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks(); vi.unstubAllEnvs(); logged.mockImplementation(() => {});
  mocks.commerce = true; mocks.db.mockReturnValue(null); mocks.member.mockResolvedValue(null);
});

describe("local database ports", () => {
  it("are published to this computer only", () => {
    const body = { HostConfig: { PortBindings: { "5432/tcp": [{ HostIp: "0.0.0.0", HostPort: "55422" }], "8000/tcp": [{ HostPort: "55421" }], "1/tcp": null } } };
    const { PortBindings } = loopbackPorts(body).HostConfig;
    expect(PortBindings["5432/tcp"]).toEqual([{ HostIp: "127.0.0.1", HostPort: "55422" }]);
    expect(PortBindings["8000/tcp"][0].HostIp).toBe("127.0.0.1");
    expect(exposedPorts({ a: [{ HostIp: "127.0.0.1", HostPort: "1" }], b: [{ HostIp: "0.0.0.0", HostPort: "2" }, { HostIp: "", HostPort: "3" }], c: null })).toEqual(["0.0.0.0:2", "0.0.0.0:3"]);
    expect(loopbackPorts(null)).toBeNull();
  });
});

describe("waitlist sign-up", () => {
  it("answers exactly the same for a new address and one already listed", async () => {
    const answers = [];
    for (const error of [null, { code: "23505" }]) {
      mocks.db.mockReturnValue({ rpc: async () => ({ data: 1, error: null }), from: () => ({ insert: async () => ({ error }) }) });
      const response = await newsletter(post("/api/newsletter", { email: "someone@example.com", consent: "true", company: "" }));
      answers.push([response.status, await response.text()]);
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0][0]).toBe(200);
  });
});

describe("rate limits without the shared counter", () => {
  it("allow less, refuse code guesses, and report the outage without visitor details", async () => {
    vi.useFakeTimers({ now: Date.now() + 3_600_000 });
    mocks.db.mockReturnValue({ rpc: async () => ({ data: null, error: { code: "PGRST000" } }) });
    const key = `contact:203.0.113.7:${crypto.randomUUID()}`;
    const answers = [];
    for (let i = 0; i < 4; i += 1) answers.push((await rateLimit(key, 4)).allowed);
    expect(answers).toEqual([true, true, false, false]);
    expect((await rateLimit(`${key}:code`, 10, 60_000, { whenUnavailable: "deny" })).allowed).toBe(false);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).not.toContain("203.0.113.7");
    vi.useRealTimers();
  });

  it("raise the shared limit and warn when visitors can't be told apart", () => {
    vi.stubEnv("TRUSTED_PROXY_PROVIDER", "none"); vi.stubEnv("VERCEL", ""); vi.stubEnv("NODE_ENV", "production");
    const headers = new Headers({ "x-forwarded-for": "203.0.113.7" });
    expect(clientLimit(headers, 3)).toBe(60);
    clientLimit(headers, 3);
    expect(logged).toHaveBeenCalledTimes(1);
  });
});

describe("stored files", () => {
  const db = (removeError: unknown, used: { data: string[] | null; error: unknown } = { data: [], error: null }, calls: string[] = []) => ({
    calls,
    rpc: async () => { calls.push("check"); return used; },
    from: () => ({
      upsert: async () => { calls.push("queue"); return { error: null }; },
      delete: () => ({ eq: () => ({ in: async () => { calls.push("unqueue"); return { error: null }; } }) }),
    }),
    storage: { from: () => ({ remove: async () => { calls.push("delete"); return { error: removeError }; } }) },
  });
  it("stay queued until the delete really worked", async () => {
    const good = db(null);
    expect(await deleteStoredFiles(good as never, "avatars", ["a/b.webp"])).toBe(true);
    expect(good.calls).toEqual(["queue", "check", "delete", "unqueue"]);
    const bad = db({ message: "offline" });
    expect(await deleteStoredFiles(bad as never, "avatars", ["a/b.webp"])).toBe(false);
    expect(bad.calls).toEqual(["queue", "check", "delete"]);
  });
  it("are kept while something uses them, or when that can't be checked", async () => {
    const shown = db(null, { data: ["a/b.webp"], error: null });
    expect(await deleteStoredFiles(shown as never, "product-images", ["a/b.webp"])).toBe(true);
    expect(shown.calls).toEqual(["queue", "check"]);
    const unknown = db(null, { data: null, error: { message: "offline" } });
    expect(await deleteStoredFiles(unknown as never, "product-images", ["a/b.webp"])).toBe(false);
    expect(unknown.calls).toEqual(["queue", "check"]);
  });
});

describe("long lists", () => {
  const rows = Array.from({ length: 401 }, (_, i) => ({ id: String(i).padStart(4, "0") }));
  it("are read to the end, and a failed page is an error rather than a short list", async () => {
    const page = async (after: string | null, size: number) => ({ data: rows.filter((row) => !after || row.id > after).slice(0, size), error: null });
    expect(await readAll(page)).toHaveLength(401);
    await expect(readAll(async (after, size) => (after ? { data: null, error: { code: "57014" } } : page(after, size)))).rejects.toMatchObject({ code: "57014" });
  });
});

describe("payments", () => {
  const ready = { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STORE_SHIPPING_COUNTRIES: "lk, LK", STORE_SHIPPING_FEE_LKR: "350" };
  const settings = (changes: Record<string, string> = {}) => paymentSettings({ ...ready, ...changes } as never);
  const body = { currency: "LKR", lines: [{ productId: crypto.randomUUID(), size: "M", color: "Black", quantity: 1 }], email: "buyer@example.com", key: crypto.randomUUID() };

  it("stay closed until every key and delivery price is set", () => {
    expect(settings()?.shippingCountries).toEqual(["LK"]);
    expect(settings()?.shippingMinor("LKR")).toBe(35_000);
    expect(settings()?.shippingMinor("USD")).toBeNull();
    for (const missing of Object.keys(ready)) expect(settings({ [missing]: "" }), missing).toBeNull();
    expect(settings({ STRIPE_SECRET_KEY: "pk_test_x" })).toBeNull();
    expect(parseShippingFee("0")).toBe(0);
    expect(parseShippingFee("free")).toBeNull();
    expect(parseShippingCountries("LK, Sri Lanka")).toEqual([]);
  });

  it("refuse checkout in launch mode, from other sites, and without settings", async () => {
    mocks.commerce = false;
    expect((await checkout(post("/api/checkout", body))).status).toBe(503);
    mocks.commerce = true;
    expect((await checkout(post("/api/checkout", body, "https://other.test"))).status).toBe(403);
    const closed = await checkout(post("/api/checkout", body));
    expect([closed.status, (await closed.json()).message]).toEqual([503, "Secure checkout is not configured yet."]);
    expect((await webhook(post("/api/webhooks/stripe", {}))).status).toBe(503);
    expect(mocks.quote).not.toHaveBeenCalled();
  });

  it("need an attempt key and an email from guests", async () => {
    for (const [name, value] of Object.entries(ready)) vi.stubEnv(name, value);
    mocks.db.mockReturnValue({ rpc: async () => ({ data: 1, error: null }) });
    for (const bad of [{ ...body, key: "1" }, { ...body, email: "" }, { ...body, lines: [] }]) {
      expect((await checkout(post("/api/checkout", bad))).status).toBe(400);
    }
    expect(mocks.quote).not.toHaveBeenCalled();
  });

  it("reuse one attempt key per cart in the browser", () => {
    const saved = new Map<string, string>();
    const store = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value), removeItem: (key: string) => void saved.delete(key) };
    const first = checkoutAttempt("cart A", false, store);
    expect(checkoutAttempt("cart A", false, store)).toEqual({ key: first.key });
    const changed = checkoutAttempt("cart B", false, store);
    expect(changed).toMatchObject({ replaces: first.key });
    expect(checkoutAttempt("cart B", true, store)).toMatchObject({ replaces: changed.key });
    forgetAttempt(store);
    expect(currentAttempt(store)).toBeNull();
  });

  it("remember their own order, cart and email, and lose the order when the cart changes", () => {
    const saved = new Map<string, string>();
    const store = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value), removeItem: (key: string) => void saved.delete(key) };
    const cart = { currency: "LKR", lines: [{ productId: "a", size: "M", color: "Black", quantity: 1 }] };
    const first = checkoutAttempt(attemptBody(cart, "buyer@example.com"), false, store);
    rememberOrder("another-key", "BRK-OTHER", store);
    expect(currentAttempt(store)?.order).toBeUndefined();
    rememberOrder(first.key, "BRK-1", store);
    expect(currentAttempt(store)?.order).toBe("BRK-1");
    expect(readAttempt(currentAttempt(store))).toEqual({ cart, email: "buyer@example.com" });
    checkoutAttempt(attemptBody({ ...cart, currency: "USD" }, "buyer@example.com"), false, store);
    expect(currentAttempt(store)?.order).toBeUndefined();
    expect(readAttempt({ key: "k", body: "cart A" })).toBeNull();
  });

  it("take only what was paid for out of the cart", () => {
    const line = (productId: string, quantity: number, size = "M") => ({ productId, quantity, size, color: "Black" }) as Parameters<typeof withoutPurchased>[0][number];
    expect(withoutPurchased([line("a", 3), line("a", 1, "L"), line("b", 1)], [line("a", 2), line("b", 1)])).toEqual([line("a", 1), line("a", 1, "L")]);
    expect(withoutPurchased([line("a", 1)], [line("a", 5)])).toEqual([]);
    expect(withoutPurchased([line("new", 1)], [line("a", 1)])).toEqual([line("new", 1)]);
  });

  it("can't be sent while their stock is missing", () => {
    expect(nextOrderStatuses("paid", true, true)).toEqual(["paid"]);
    expect(nextOrderStatuses("paid", false, true)).toEqual(["paid", "refunded"]);
  });

  it("decide the status of online orders, not staff", () => {
    expect(nextOrderStatuses("pending", true)).toEqual(["pending"]);
    expect(nextOrderStatuses("paid", true)).toEqual(["paid", "fulfilled"]);
    expect(nextOrderStatuses("pending", false)).toEqual(["pending", "paid", "cancelled"]);
    for (const online of [true, false]) expect(nextOrderStatuses("refunded", online)).toEqual(["refunded"]);
  });
});
