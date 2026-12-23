import type { Metadata } from "next";
import { headers } from "next/headers";
import { HomeView } from "@/components/home-view";
import { ItemReviews, ReviewsSection } from "@/components/reviews-section";
import { socialLinks } from "@/data/site";
import { homeProducts } from "@/lib/catalog";
import { withDrawings } from "@/lib/avatar";
import { authEnabled, commerceEnabled } from "@/lib/features";
import { getCurrentMember } from "@/lib/member";
import { getApprovedReviews, getLatestItemReviews, getOwnReview } from "@/lib/review-store";
import { reviewAccountName } from "@/lib/reviews";
import { homeJsonLd, pageMetadata } from "@/lib/seo";
import { getActiveEvent } from "@/lib/site-event-state";
import { getCatalog } from "@/lib/store";

export const metadata: Metadata = pageMetadata({ path: "/" });

export default async function Home() {
  const [requestHeaders, products, activeEvent, shopReviews, itemReviews, member] = await Promise.all([
    headers(), getCatalog(), getActiveEvent(), getApprovedReviews(null, 24), getLatestItemReviews(), getCurrentMember(),
  ]);
  const own = member && shopReviews ? await getOwnReview(null, member.id) : null;
  const shopItems = withDrawings(shopReviews?.items ?? []);
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  const jsonLd = homeJsonLd(socialLinks.map((link) => link.href));

  return (
    <>
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <HomeView products={homeProducts(products)} commerceEnabled={commerceEnabled} activeEvent={activeEvent}
        reviews={shopReviews && <div className="home-reviews">
          <div className="page-shell"><ReviewsSection product={null} reviews={{ ...shopReviews, items: shopItems }} canWrite={authEnabled && own !== undefined}
            reviewer={member && { own: own ?? null, accountName: reviewAccountName(member), accountPhoto: member.avatarUrl }} /></div>
          <ItemReviews reviews={withDrawings(itemReviews, shopItems.map((review) => review.photo)).map((review) => ({ ...review, productImage: products.find((product) => product.slug === review.productSlug)?.images[0] }))} />
        </div>} />
    </>
  );
}
