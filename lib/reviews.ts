import { z } from "zod";

import { DRAWN_AVATARS } from "@/lib/avatar";

// Review rules shared by the product page, the server actions, and the Control
// Room. Client-safe: no server imports. Limits match the reviews table.

export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export type ReviewFilter = ReviewStatus | "all";

export const RATINGS = [1, 2, 3, 4, 5] as const;
export const REVIEW_NAME_MAX = 40;
export const REVIEW_BODY_MIN = 10;
export const REVIEW_BODY_MAX = 1000;

/** An approved review, as every visitor sees it. */
export type PublicReview = { id: string; name: string; photo: string | null; rating: number; body: string; date: string; verified: boolean };
/** A product review shown away from its product, such as on the home page. */
export type ItemReview = PublicReview & { productName: string; productSlug: string; productImage?: string };
/** `stars` counts the 1, 2, 3, 4 and 5 star reviews, in that order. */
export type ReviewSummary = { count: number; average: number | null; stars: number[]; items: PublicReview[] };
/** The signed-in member's own review of a product or the shop, whatever its status. */
export type OwnReview = { name: string; photo: string | null; rating: number; body: string; status: ReviewStatus };

// Control characters, and marks that flip the direction of the text around them.
// Zero-width joiners stay: Sinhala needs them.
const UNSAFE_MARKS = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;
const length = (value: string) => [...value].length;

const invalid = "Check the form and try again.";
const line = z.string().max(4000, invalid).transform((value) => value.replace(/\s+/g, " ").replace(UNSAFE_MARKS, "").trim());
const paragraph = z.string().max(8000, invalid).transform((value) => value
  .replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(UNSAFE_MARKS, "").replace(/\n{3,}/g, "\n\n").trim());

/** What a review is about: a product's ID, or the shop itself, which is stored as null. */
export const SHOP_SUBJECT = "shop";
const subject = z.union([z.literal(SHOP_SUBJECT).transform(() => null), z.string().uuid()], { message: invalid });

export const ACCOUNT_PHOTO = "account";

export const reviewSchema = z.object({
  productId: subject,
  rating: z.string().regex(/^[1-5]$/, "Choose a rating from 1 to 5 stars.").transform(Number),
  name: line.refine((value) => length(value) >= 2, "Enter the name to show with your review.")
    .refine((value) => length(value) <= REVIEW_NAME_MAX, "Use 40 characters or fewer for your name."),
  /** The account's own photo, or one of the site's drawings; the server turns it into an address. */
  avatar: z.union([z.literal(ACCOUNT_PHOTO), z.enum(DRAWN_AVATARS.map(String)).transform(Number)], { message: invalid }),
  body: paragraph.refine((value) => length(value) >= REVIEW_BODY_MIN, "Write at least 10 characters.")
    .refine((value) => length(value) <= REVIEW_BODY_MAX, "Use 1,000 characters or fewer."),
});

export const reviewSubjectSchema = z.object({ productId: subject });

export const reviewStatusSchema = z.object({
  id: z.string().uuid(invalid),
  status: z.enum(["approved", "rejected"], { message: invalid }),
  /** When the text on the moderator's screen was written, so a newer edit is never approved unseen. */
  version: z.string().datetime({ offset: true, message: invalid }),
});

/** `?status=` on the reviews page; anything unexpected shows the ones waiting. */
export function parseReviewFilter(value: unknown): ReviewFilter {
  const parsed = z.enum([...REVIEW_STATUSES, "all"]).safeParse(Array.isArray(value) ? value[0] : value);
  return parsed.success ? parsed.data : "pending";
}

/** `?about=` on the reviews page: the shop's own reviews, the items', or both. */
export type ReviewAbout = "all" | "shop" | "items";
export function parseReviewAbout(value: unknown): ReviewAbout {
  return value === "shop" || value === "items" ? value : "all";
}

/** The account name a member may choose to show. Empty when it comes from their email address, which must stay private. */
export function reviewAccountName(member: { name: string; email: string }) {
  const name = member.name.replace(UNSAFE_MARKS, "").replace(/\s+/g, " ").trim();
  if (name.includes("@") || name.toLowerCase() === member.email.split("@")[0].toLowerCase()) return "";
  return length(name) >= 2 && length(name) <= REVIEW_NAME_MAX ? name : "";
}
