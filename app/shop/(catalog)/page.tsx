import { getUsdRate } from "@/lib/exchange-rates";
import { notFound } from "next/navigation";
import { CatalogUnavailable } from "@/components/catalog-unavailable";
import { ShopCatalog } from "@/components/shop-catalog";
import { commerceEnabled } from "@/lib/features";
import { localizedMetadata } from "@/lib/page-seo";
import { readCatalog, readCatalogCollections } from "@/lib/store";

export const generateMetadata = () => localizedMetadata({ title: "Official Merch & T-Shirts", description: "Shop official BRAKMASRA merch: oversized graphic T-shirts in black and white, priced in Sri Lankan rupees.", path: "/shop" }, { title: "නිල භාණ්ඩ සහ ටී-ෂර්ට්", description: "BRAKMASRA නිල භාණ්ඩ මිලදී ගන්න: කළු සහ සුදු ඕවර්සයිස් ග්‍රැෆික් ටී-ෂර්ට්, ශ්‍රී ලංකා රුපියල් වලින්." });

export default async function ShopPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [catalog, groups, params, usdRate] = await Promise.all([readCatalog(), readCatalogCollections(), searchParams, commerceEnabled ? getUsdRate() : Promise.resolve(null)]);
  // A collection page also needs the collections; the plain shop works without them.
  if (!catalog.available || (params.collection && !groups.available)) {
    return <div className="page-shell page-top shop-page"><CatalogUnavailable /></div>;
  }
  const products = catalog.items;
  const collections = groups.items;
  const selected = typeof params.collection === "string" ? collections.find((item) => item.slug === params.collection) : undefined;
  if (params.collection && !selected) notFound();
  const visible = selected && params.saved !== "1" ? selected.productIds.flatMap((id) => products.filter((product) => product.id === id)) : products;
  return (
    <div className="page-shell page-top shop-page">
      <ShopCatalog usdRate={usdRate} products={visible} commerceEnabled={commerceEnabled} collections={collections.map(({slug,name}) => ({slug,name}))} collection={selected ? { name: selected.name, description: selected.description } : undefined} />
    </div>
  );
}
