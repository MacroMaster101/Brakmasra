import type { Metadata } from "next";
import { headers } from "next/headers";
import { HomeView } from "@/components/home-view";
import { socialLinks } from "@/data/site";
import { homeProducts } from "@/lib/catalog";
import { commerceEnabled } from "@/lib/features";
import { homeJsonLd, pageMetadata } from "@/lib/seo";
import { getActiveEvent } from "@/lib/site-event-state";
import { getCatalog } from "@/lib/store";

export const metadata: Metadata = pageMetadata({ path: "/" });

export default async function Home() {
  const [requestHeaders, products, activeEvent] = await Promise.all([headers(), getCatalog(), getActiveEvent()]);
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  const jsonLd = homeJsonLd(socialLinks.map((link) => link.href));

  return (
    <>
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <HomeView products={homeProducts(products)} commerceEnabled={commerceEnabled} activeEvent={activeEvent} />
    </>
  );
}
