import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogUnavailable } from "@/components/catalog-unavailable";
import { JsonLd } from "@/components/json-ld";
import { ProductDetails } from "@/components/product-details";
import { withDrawings } from "@/lib/avatar";
import { ReviewsSection } from "@/components/reviews-section";
import { chatOrders } from "@/lib/chat-orders";
import { authEnabled, commerceEnabled } from "@/lib/features";
import { getCurrentMember } from "@/lib/member";
import { getApprovedReviews, getOwnReview } from "@/lib/review-store";
import { reviewAccountName } from "@/lib/reviews";
import { breadcrumbJsonLd, pageMetadata, productJsonLd } from "@/lib/seo";
import { readCatalog } from "@/lib/store";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ slug }, catalog] = await Promise.all([params, readCatalog()]);
  if (!catalog.available) return { title: "Shop unavailable", robots: { index: false, follow: true } };
  const product = catalog.items.find((item) => item.slug === slug);
  if (!product) return { title: "Product not found" };
  return {
    ...pageMetadata({ title: product.name, description: product.description, path: `/shop/${product.slug}`, images: product.images.slice(0, 1) }),
    robots: product.preview ? { index: false, follow: false } : undefined,
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const read = await readCatalog();
  if (!read.available) return <div className="page-shell page-top product-page"><CatalogUnavailable /></div>;
  const catalog = read.items;
  const product = catalog.find(item => item.slug === slug);
  if (!product) notFound();

  const [reviews, member] = await Promise.all([product.preview ? null : getApprovedReviews(product.id), getCurrentMember()]);
  const own = member && reviews ? await getOwnReview(product.id, member.id) : null;
  // Without the member's own review the form would look empty and replace it, so it stays closed.
  const canWriteReview = authEnabled && reviews !== null && own !== undefined;

  return (
    <div className="page-shell page-top product-page">
      {!product.preview && (
        <JsonLd data={[productJsonLd(product, reviews), breadcrumbJsonLd([{ name: "Shop", path: "/shop" }, { name: product.name, path: `/shop/${product.slug}` }])]} />
      )}
      <ProductDetails key={product.slug} product={product} chatOrders={chatOrders()} related={catalog.filter(item => item.slug !== product.slug).sort((a, b) => Number(b.category === product.category) - Number(a.category === product.category)).slice(0, 4)} commerceEnabled={commerceEnabled}
        rating={reviews && reviews.average !== null ? { average: reviews.average, count: reviews.count } : null}
        reviews={!product.preview && <ReviewsSection product={{ id: product.id, slug: product.slug }} reviews={reviews && { ...reviews, items: withDrawings(reviews.items) }} canWrite={canWriteReview}
          reviewer={member && { own: own ?? null, accountName: reviewAccountName(member), accountPhoto: member.avatarUrl }} />} />
    </div>
  );
}
