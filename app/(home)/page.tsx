import { HomeView } from "@/components/home-view";
import { JsonLd } from "@/components/json-ld";
import { ItemReviews, ReviewsSection } from "@/components/reviews-section";
import { officialProfiles } from "@/data/site";
import { homeProducts } from "@/lib/catalog";
import { withDrawings } from "@/lib/avatar";
import { authEnabled, commerceEnabled } from "@/lib/features";
import { getCurrentMember } from "@/lib/member";
import { getApprovedReviews, getLatestItemReviews, getOwnReview } from "@/lib/review-store";
import { reviewAccountName } from "@/lib/reviews";
import { localizedMetadata } from "@/lib/page-seo";
import { homeJsonLd } from "@/lib/seo";
import { getActiveEvent } from "@/lib/site-event-state";
import { getCatalog } from "@/lib/store";

export const generateMetadata = () => localizedMetadata({ path: "/" }, { description: "BRAKMASRA නිල වෙළඳසැල, ශ්‍රී ලංකාවෙන්. අභිරහස් ගමන් සහ හොල්මන් ස්ථානවලින් පණ ලද කළු සහ සුදු ඕවර්සයිස් ග්‍රැෆික් ටී-ෂර්ට්." });

export default async function Home() {
  const [products, activeEvent, shopReviews, itemReviews, member] = await Promise.all([
    getCatalog(), getActiveEvent(), getApprovedReviews(null, 24), getLatestItemReviews(), getCurrentMember(),
  ]);
  const own = member && shopReviews ? await getOwnReview(null, member.id) : null;
  const shopItems = withDrawings(shopReviews?.items ?? []);

  return (
    <>
      <JsonLd data={homeJsonLd(officialProfiles)} />
      <HomeView products={homeProducts(products)} commerceEnabled={commerceEnabled} activeEvent={activeEvent}
        reviews={shopReviews && <div className="home-reviews">
          <div className="page-shell"><ReviewsSection product={null} reviews={{ ...shopReviews, items: shopItems }} canWrite={authEnabled && own !== undefined}
            reviewer={member && { own: own ?? null, accountName: reviewAccountName(member), accountPhoto: member.avatarUrl }} /></div>
          <ItemReviews reviews={withDrawings(itemReviews, shopItems.map((review) => review.photo)).map((review) => ({ ...review, productImage: products.find((product) => product.slug === review.productSlug)?.images[0] }))} />
        </div>} />
    </>
  );
}
