import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/shop/review-actions", () => ({ saveReviewAction: vi.fn(), deleteOwnReviewAction: vi.fn() }));
vi.mock("@/app/account/avatar-actions", () => ({ uploadAvatarAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { drawnAvatar, withDrawings } from "@/lib/avatar";
import { LanguageProvider } from "@/components/language-provider";
import { ItemReviews, ReviewsSection, type Reviewer } from "@/components/reviews-section";
import { parseReviewFilter, reviewAccountName, reviewSchema, reviewStatusSchema, type ReviewSummary as Reviews } from "@/lib/reviews";

const productId = "00000000-0000-4000-8000-000000000001";
const input = { productId, rating: "5", name: "Nimal", avatar: "3", body: "Great print and a heavy fabric." };

describe("review input", () => {
  it("accepts a normal review", () => {
    expect(reviewSchema.parse(input)).toEqual({ ...input, rating: 5, avatar: 3 });
    expect(reviewSchema.parse({ ...input, productId: "shop" }).productId).toBeNull();
  });

  it.each([
    ["no rating", { rating: "" }], ["a rating of 0", { rating: "0" }], ["a rating of 6", { rating: "6" }], ["half stars", { rating: "4.5" }],
    ["a name that is too short", { name: " a " }], ["a name that is too long", { name: "n".repeat(41) }],
    ["a review that is too short", { body: "good      \n\n  " }], ["a review that is too long", { body: "x".repeat(1001) }],
    ["an unknown product", { productId: "tee" }],
    ["no picture", { avatar: "" }], ["an unknown drawing", { avatar: "37" }], ["a picture from elsewhere", { avatar: "https://example.com/x.webp" }],
  ])("refuses %s", (_name, change) => {
    expect(reviewSchema.safeParse({ ...input, ...change }).success).toBe(false);
  });

  it("removes hidden control and direction marks but keeps Sinhala joiners", () => {
    const parsed = reviewSchema.parse({ ...input, name: "ශ්\u200dරී\u202e", body: "ශ්\u200dරී ලංකාවේ\u0000 හොඳම ටී ෂර්ට්\r\n\r\n\r\n\r\nස්තුතියි" });
    expect(parsed.name).toBe("ශ්\u200dරී");
    expect(parsed.body).toBe("ශ්\u200dරී ලංකාවේ හොඳම ටී ෂර්ට්\n\nස්තුතියි");
  });

  it("never offers part of an email address as the public name", () => {
    expect(reviewAccountName({ name: "Kasun Perera", email: "kp@example.com" })).toBe("Kasun Perera");
    expect(reviewAccountName({ name: "kasun.1998", email: "kasun.1998@example.com" })).toBe("");
    expect(reviewAccountName({ name: "kasun@example.com", email: "other@example.com" })).toBe("");
  });

  it("lets the Control Room only publish or hide, and only a known version", () => {
    const decision = { id: productId, status: "approved", version: "2026-12-23T10:00:00.123+00:00" };
    expect(reviewStatusSchema.safeParse(decision).success).toBe(true);
    expect(reviewStatusSchema.safeParse({ ...decision, status: "pending" }).success).toBe(false);
    expect(reviewStatusSchema.safeParse({ ...decision, version: "" }).success).toBe(false);
    expect(parseReviewFilter("approved")).toBe("approved");
    expect(parseReviewFilter("anything")).toBe("pending");
  });
});

describe("reviews on a product page", () => {
  const none: Reviews = { count: 0, average: null, stars: [0, 0, 0, 0, 0], items: [] };
  const some: Reviews = { count: 1, average: 4, stars: [0, 0, 0, 1, 0], items: [{ id: "1", name: "Nimal", photo: null, rating: 4, body: "<b>Nice</b> tee, good fit.", date: "2026-12-23T10:00:00Z", verified: false }] };
  const show = (reviews: Reviews | null, reviewer: Reviewer = null, canWrite = true) => renderToStaticMarkup(
    <LanguageProvider initialLang="en"><ReviewsSection product={{ id: productId, slug: "haunting-tee" }} reviews={reviews} reviewer={reviewer} canWrite={canWrite} /></LanguageProvider>);

  it("asks visitors to sign in and brings them back to the product", () => {
    const html = show(none);
    expect(html).toContain("No reviews yet");
    expect(html).toContain("Anyone can read reviews");
    expect(html).toContain("/login?next=%2Fshop%2Fhaunting-tee%23reviews");
    expect(html).not.toContain("<form");
  });

  it("shows the form to a signed-in member", () => {
    const html = show(none, { own: null, accountName: "Kasun", accountPhoto: null });
    expect(html).toContain("<form");
    expect(html).toContain("My account name: Kasun");
    expect(html).toContain("A different name");
    expect(html).toContain('name="name" value="Kasun"');
    expect(show(none, { own: null, accountName: "", accountPhoto: null })).not.toContain("My account name");
    expect(html).not.toContain("My account photo");
    expect(html).toMatch(/type="hidden" name="avatar" value="\d+"/);
    expect(html).toContain("Random");
    expect(show(none, { own: null, accountName: "Kasun", accountPhoto: "https://lh3.googleusercontent.com/a/x" })).toContain('name="avatar" value="account"');
  });

  it("shows members their own review and its status instead of a second form", () => {
    const html = show(none, { own: { name: "Kasun", photo: null, rating: 5, body: "My own words.", status: "pending" }, accountName: "", accountPhoto: null });
    expect(html).toContain("Waiting for approval");
    expect(html).not.toContain("<form");
  });

  it("shows review text as text, and the badge only for proven buyers", () => {
    const html = show(some);
    expect(html).toContain("&lt;b&gt;Nice&lt;/b&gt;");
    expect(html).not.toContain("Verified buyer");
    expect(show({ ...some, items: [{ ...some.items[0], verified: true }] })).toContain("Verified buyer");
  });

  it("shows a photo when there is one, a drawing when not, and six reviews to start", () => {
    const html = show({ count: 8, average: 4, stars: [0, 0, 0, 8, 0], items: Array.from({ length: 8 }, (_, id) => ({ ...some.items[0], id: String(id), photo: id === 0 ? "https://lh3.googleusercontent.com/a/x" : null })) });
    expect(html).toContain("https://lh3.googleusercontent.com/a/x");
    expect(new Set(html.match(/images\/avatars\/\d+\.webp/g)).size).toBeGreaterThan(0);
    expect(html.match(/class="review-card"/g)).toHaveLength(6);
    expect(html).toContain("Show more reviews");
    expect(show(some)).not.toContain("Show more reviews");
  });

  it("never repeats a drawing in a list, and does not offer one that is taken", () => {
    const list = withDrawings(Array.from({ length: 30 }, (_, id) => ({ ...some.items[0], id: `review-${id}`, photo: id === 5 ? drawnAvatar(7) : null })), [drawnAvatar(8)]);
    const photos = list.map((review) => review.photo);
    expect(new Set(photos).size).toBe(30);
    expect(photos).not.toContain(drawnAvatar(8));
    const taken = [1, 2, 3, 4, 5].map((id) => ({ ...some.items[0], id: `review-${id}`, photo: drawnAvatar(id) }));
    const html = show({ ...some, items: taken }, { own: null, accountName: "", accountPhoto: null });
    expect(html).not.toMatch(/name="avatar" value="[1-5]"/);
  });

  it("keeps shop reviews and item reviews apart on the home page", () => {
    const shop = renderToStaticMarkup(<LanguageProvider initialLang="en"><ReviewsSection product={null} reviews={none} reviewer={{ own: null, accountName: "", accountPhoto: null }} canWrite /></LanguageProvider>);
    expect(shop).toContain("Review our shop");
    expect(shop).toContain('name="productId" value="shop"');
    const items = renderToStaticMarkup(<LanguageProvider initialLang="en"><ItemReviews reviews={[{ ...some.items[0], productName: "Haunting Tee", productSlug: "haunting-tee" }]} /></LanguageProvider>);
    expect(items).toContain('href="/shop/haunting-tee#reviews"');
    expect(items).not.toContain("review-wall");
    const many = renderToStaticMarkup(<LanguageProvider initialLang="en"><ItemReviews reviews={Array.from({ length: 5 }, (_, id) => ({ ...some.items[0], id: String(id), productName: "Haunting Tee", productSlug: "haunting-tee" }))} /></LanguageProvider>);
    expect(many).toMatch(/<ul aria-hidden="true" inert="">/);
    expect(renderToStaticMarkup(<LanguageProvider initialLang="en"><ItemReviews reviews={[]} /></LanguageProvider>)).toBe("");
  });

  it("says so when reviews can't be read, and takes no new ones", () => {
    const html = show(null, { own: null, accountName: "", accountPhoto: null }, false);
    expect(html).toContain("Reviews can&#x27;t be loaded");
    expect(html).not.toContain("<form");
  });
});
