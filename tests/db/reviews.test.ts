import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ member: null as null | { id: string; email: string; name: string; role: string | null; avatarUrl?: string | null } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ getAll: () => [] }) }));
vi.mock("@/lib/features", async (load) => ({ ...(await load<object>()), authEnabled: true, authDemoMode: false }));
vi.mock("@/lib/member", async (load) => ({ ...(await load<object>()), getCurrentMember: async () => session.member }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ allowed: true, remaining: 1 }) }));

import { anonymous, cleanProducts, cleanUsers, makeProduct, makeUser, sql } from "./setup";
import { deleteReviewAction, updateReviewStatusAction } from "@/app/admin/review-actions";
import { deleteOwnReviewAction, saveReviewAction } from "@/app/shop/review-actions";
import { countWaitingReviews, getApprovedReviews, getLatestItemReviews, getOwnReview, listReviews } from "@/lib/review-store";

const idle = { status: "idle" as const, message: "" };
const form = (values: Record<string, string>) => { const data = new FormData(); for (const [key, value] of Object.entries(values)) data.set(key, value); return data; };
async function signIn(role: string | null = null) {
  const user = await makeUser(role ?? undefined);
  session.member = { ...user, name: "Test Person", role };
  return user;
}
const write = (productId: string, change: Record<string, string> = {}) =>
  saveReviewAction(idle, form({ productId, rating: "5", name: "Nimal", avatar: "3", body: "A very good tee, honestly.", ...change }));
const row = async (productId: string) => (await sql`SELECT * FROM reviews WHERE product_id = ${productId}`)[0];
/** The review as the Control Room lists it. */
const waiting = async (productId: string) => {
  const { id } = await row(productId);
  return (await listReviews("all"))!.find((review) => review.id === id)!;
};

afterEach(async () => { session.member = null; await cleanProducts(); });
afterAll(async () => { await cleanUsers(); await sql.end(); });

describe("reviews", () => {
  it("needs a signed-in member and a product that is on sale", async () => {
    const { productId } = await makeProduct(1);
    expect((await write(productId)).status).toBe("error");
    await signIn();
    await sql`UPDATE products SET status = 'archived' WHERE id = ${productId}`;
    expect((await write(productId)).message).toBe("This product is no longer in the shop.");
    expect(await row(productId)).toBeUndefined();
  });

  it("publishes only after approval, and an edit waits again", async () => {
    const { productId } = await makeProduct(1);
    const author = await signIn();
    const before = (await countWaitingReviews())!;
    expect((await write(productId)).status).toBe("success");
    expect(await countWaitingReviews()).toBe(before + 1);
    expect(await getApprovedReviews(productId)).toEqual({ count: 0, average: null, stars: [0, 0, 0, 0, 0], items: [] });
    expect((await getOwnReview(productId, author.id))?.status).toBe("pending");

    const seen = await waiting(productId);
    const writer = session.member;
    await signIn("staff");
    expect((await updateReviewStatusAction(idle, form({ id: seen.id, status: "approved", version: seen.version }))).status).toBe("success");
    const shown = await getApprovedReviews(productId);
    expect(shown).toMatchObject({ count: 1, average: 5, stars: [0, 0, 0, 0, 1], items: [{ name: "Nimal", rating: 5, verified: false }] });
    expect(JSON.stringify(shown)).not.toContain(author.id);
    expect(JSON.stringify(shown)).not.toContain(author.email);

    session.member = writer;
    await write(productId, { rating: "2", body: "Changed my mind about this tee." });
    expect((await sql`SELECT count(*)::int AS n FROM reviews WHERE product_id = ${productId}`)[0].n).toBe(1);
    expect((await getApprovedReviews(productId))?.count).toBe(0);
  });

  it("shows a drawing, or the photo of the signed-in account, never an address from the form", async () => {
    const { productId } = await makeProduct(1);
    const author = await signIn();
    session.member!.avatarUrl = "https://lh3.googleusercontent.com/a/x";
    await write(productId);
    expect((await row(productId)).avatar_url).toBe("/images/avatars/3.webp");
    await write(productId, { avatar: "account" });
    expect((await getOwnReview(productId, author.id))?.photo).toBe("https://lh3.googleusercontent.com/a/x");
    expect((await write(productId, { avatar: "https://example.com/x.webp" })).status).toBe("error");
  });

  it("never approves words the moderator has not seen", async () => {
    const { productId } = await makeProduct(1);
    await signIn();
    await write(productId);
    const seen = await waiting(productId);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await write(productId, { body: "Something quite different now." });
    await signIn("owner");
    expect((await updateReviewStatusAction(idle, form({ id: seen.id, status: "approved", version: seen.version }))).status).toBe("error");
    expect((await row(productId)).status).toBe("pending");
  });

  it("keeps shop reviews apart from item reviews, one of each per member", async () => {
    const { productId, slug } = await makeProduct(1);
    const author = await signIn();
    const before = (await getApprovedReviews(null))!.count;
    await write(productId, { body: "This one is about the tee." });
    await write("shop", { rating: "3", body: "First words about the shop." });
    await write("shop", { rating: "4", body: "This one is about the shop." });
    const mine = await sql`SELECT product_id, body FROM reviews WHERE user_id = ${author.id}`;
    expect(mine).toHaveLength(2);
    expect((await getOwnReview(null, author.id))?.body).toBe("This one is about the shop.");
    expect((await getOwnReview(productId, author.id))?.body).toBe("This one is about the tee.");
    await sql`UPDATE reviews SET status = 'approved' WHERE user_id = ${author.id}`;

    const shop = (await getApprovedReviews(null))!;
    expect(shop.count).toBe(before + 1);
    expect(shop.items[0].body).toBe("This one is about the shop.");
    expect((await getApprovedReviews(productId))?.items.map((review) => review.body)).toEqual(["This one is about the tee."]);
    expect((await getLatestItemReviews())[0]).toMatchObject({ productSlug: slug, body: "This one is about the tee." });
    expect((await listReviews("all", "shop"))!.every((review) => review.product === null)).toBe(true);
    expect((await listReviews("all", "items"))!.every((review) => review.product !== null)).toBe(true);

    await sql`UPDATE products SET status = 'draft' WHERE id = ${productId}`;
    expect((await getLatestItemReviews()).some((review) => review.productSlug === slug)).toBe(false);
    expect((await deleteOwnReviewAction(idle, form({ productId: "shop" }))).status).toBe("success");
    expect(await sql`SELECT 1 FROM reviews WHERE user_id = ${author.id}`).toHaveLength(1);
  });

  it("lets members delete only their own review", async () => {
    const { productId } = await makeProduct(1);
    await signIn();
    await write(productId);
    const writer = session.member;
    await signIn();
    await deleteOwnReviewAction(idle, form({ productId }));
    expect(await row(productId)).toBeDefined();
    session.member = writer;
    expect((await deleteOwnReviewAction(idle, form({ productId }))).status).toBe("success");
    expect(await row(productId)).toBeUndefined();
  });

  it("keeps moderation to staff, and deleting to owners", async () => {
    const { productId } = await makeProduct(1);
    await signIn();
    await write(productId);
    const seen = await waiting(productId);
    expect((await updateReviewStatusAction(idle, form({ id: seen.id, status: "approved", version: seen.version }))).status).toBe("error");
    await signIn("staff");
    expect((await deleteReviewAction(idle, form({ id: seen.id }))).status).toBe("error");
    expect(await row(productId)).toMatchObject({ status: "pending" });
    await signIn("owner");
    expect((await deleteReviewAction(idle, form({ id: seen.id }))).status).toBe("success");
    const [log] = await sql`SELECT outcome FROM admin_audit_logs WHERE action = 'review.delete' AND entity_id = ${seen.id} AND outcome = 'done'`;
    expect(log).toBeDefined();
  });

  it("marks a verified buyer only for a paid order on the same account", async () => {
    const { productId, variantId } = await makeProduct(5);
    const buyer = await signIn();
    await write(productId);
    await sql`UPDATE reviews SET status = 'approved' WHERE product_id = ${productId}`;
    const [order] = await sql`INSERT INTO orders (public_id, status, currency, subtotal_minor, total_minor, customer_email, customer_user_id)
      VALUES (${`DBTEST-${crypto.randomUUID()}`}, 'pending', 'LKR', 100, 100, ${buyer.email}, ${buyer.id}) RETURNING id`;
    await sql`INSERT INTO order_items (order_id, variant_id, product_name, quantity, unit_price_minor) VALUES (${order.id}, ${variantId}, 'Tee', 1, 100)`;
    expect((await getApprovedReviews(productId))?.items[0].verified).toBe(false);
    await sql`UPDATE orders SET status = 'paid' WHERE id = ${order.id}`;
    expect((await getApprovedReviews(productId))?.items[0].verified).toBe(true);
  });

  it("gives browsers no direct access, and goes with the account", async () => {
    const { productId } = await makeProduct(1);
    const author = await signIn();
    await write(productId);
    const visitor = anonymous();
    expect((await visitor.from("reviews").select("*")).error).not.toBeNull();
    expect((await visitor.from("reviews").insert({ product_id: productId, user_id: author.id, author_name: "Fake", rating: 5, body: "Fake review text here", status: "approved" })).error).not.toBeNull();
    expect((await visitor.rpc("approved_reviews", { p_product_id: productId, p_limit: 5 })).error).not.toBeNull();
    await sql`DELETE FROM auth.users WHERE id = ${author.id}`;
    expect(await row(productId)).toBeUndefined();
  });
});
