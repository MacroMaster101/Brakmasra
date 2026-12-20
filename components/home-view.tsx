"use client";

import Image from "@/components/store-image";
import Link from "next/link";
import {
  ArrowUpRight,
  Headphones,
  PackageOpen,
  BadgeCheck,
  Truck,
} from "lucide-react";
import { useState } from "react";
import { ProductCard } from "@/components/product-card";
import { NewsletterForm } from "@/components/newsletter-form";
import { Reveal } from "@/components/reveal";
import { useLanguage } from "@/components/language-provider";
import type { Product } from "@/data/products";
import { Testimonials } from "@/components/testimonials";
import { CampaignHero } from "@/components/campaign-hero";
import { ChristmasSale } from "@/components/christmas-sale";
import type { SiteEventId } from "@/lib/site-events";

/** The merchant's own photographs. Designs without a slug are not in the shop yet, so they do not link. */
const SHIRT_WALL: { photo: string; name: string; slug?: string }[] = [
  { photo: "caged-freedom", name: "Caged Freedom Tee", slug: "caged-freedom-tee" },
  { photo: "front-white", name: "BRAKMASRA white tee" },
  { photo: "eternal-watcher", name: "Eternal Watcher Tee", slug: "eternal-watcher-tee" },
  { photo: "paradise-lost", name: "Paradise Lost Tee", slug: "paradise-lost-tee" },
  { photo: "haunting", name: "BRAKMASRA Haunting tee" },
  { photo: "naga-guard", name: "Naga Guard Tee", slug: "naga-guard-tee" },
  { photo: "intoxicated-medusa", name: "Intoxicated Medusa Tee", slug: "intoxicated-medusa-tee" },
  { photo: "the-unity", name: "The Unity tee" },
  { photo: "hour-of-death", name: "Hour of Death tee" },
  { photo: "vigorous-archangel", name: "Vigorous Archangel Tee", slug: "vigorous-archangel-tee" },
  { photo: "ruthless", name: "Ruthless Tee", slug: "ruthless-tee" },
  { photo: "many-arms", name: "BRAKMASRA many-armed goddess tee" },
  { photo: "front-black", name: "BRAKMASRA black tee" },
  { photo: "look-for-the-light", name: "Look for the Light Tee", slug: "look-for-the-light-tee" },
  { photo: "silent-faith", name: "Silent Faith Tee", slug: "silent-faith-tee" },
];

export function HomeView({
  products,
  commerceEnabled,
  activeEvent = null,
}: {
  products: Product[];
  commerceEnabled: boolean;
  activeEvent?: SiteEventId | null;
}) {
  const { t } = useLanguage();
  const [filter, setFilter] = useState("all");
  const visible = products.filter(
    (product) =>
      filter === "all" ||
      product.colors.some((color) => color.toLowerCase().includes(filter)),
  );
  const collections = [
    {
      title: t.storeBlackTees,
      description: t.storeBlackDesc,
      image: "/images/models/caged-freedom.webp",
      href: "/shop?color=black",
    },
    {
      title: t.storeWhiteTees,
      description: t.storeWhiteDesc,
      image: "/images/models/paradise-lost.webp",
      href: "/shop?color=white",
    },
    {
      title: t.storeAllTees,
      description: t.storeAllDesc,
      image: "/images/models/intoxicated-medusa.webp",
      href: "/shop",
    },
  ];
  const looks = [
    { alt: t.productPhotoAlt("Paradise Lost Tee"), image: "/images/about/paradise-courtyard.webp", href: "/shop/paradise-lost-tee" },
    { alt: t.productPhotoAlt(t.storeAllTees), image: "/images/journal/courtyard-feature.webp", href: "/shop" },
    { alt: t.productPhotoAlt("Caged Freedom Tee"), image: "/images/journal/graphic-care-portrait.webp", href: "/shop/caged-freedom-tee" },
    { alt: t.lookbookSeatedAlt, image: "/images/shoot/duo-seated.webp", href: "/shop?color=black" },
    { alt: t.lookbookBackAlt, image: "/images/shoot/duo-back.webp", href: "/shop" },
    { alt: t.lookbookLeanAlt, image: "/images/shoot/duo-lean.webp", href: "/shop?color=white" },
  ];
  const inShop = new Set(products.map((product) => product.slug));
  // Two identical rows make the loop seamless; the copy is hidden from keyboards and screen readers.
  const shirtRow = (copy: boolean) => (
    <div className="shirt-wall-row" aria-hidden={copy || undefined} inert={copy}>
      {SHIRT_WALL.map(({ photo, name, slug }) => {
        const image = <Image src={`/images/hanger/${photo}.webp`} alt={copy ? "" : t.productPhotoAlt(name)} width={300} height={400} sizes="300px" quality={90} />;
        return slug && inShop.has(slug)
          ? <Link key={photo} href={`/shop/${slug}`}>{image}</Link>
          : <span key={photo}>{image}</span>;
      })}
    </div>
  );
  return (
    <div className="storefront-home">
      <CampaignHero activeEvent={activeEvent} />
      {!commerceEnabled && (
        <aside className="store-launch-note">
          <div className="page-shell">
            <strong>{t.homeNoticeTitle}</strong>
            <span>{t.homeNoticeDesc}</span>
          </div>
        </aside>
      )}
      <section className="page-shell arrivals-section" id="collection">
        <Reveal>
          <div className="store-section-heading">
            <h2>{t.storeNewArrivals}</h2>
            <p>{t.homeSignsDesc}</p>
          </div>
        </Reveal>
        <div
          className="collection-tabs"
          role="group"
          aria-label={t.shopFilterLabel}
        >
          {[
            ["all", t.storeAllTees],
            ["black", t.storeBlackTees],
            ["white", t.storeWhiteTees],
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {visible.length ? (
          <div className="product-grid">
            {visible.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                commerceEnabled={commerceEnabled}
              />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <p>{t.shopNoResultsDesc}</p>
          </div>
        )}
        <div className="section-view-all">
          <Link className="button button-secondary" href="/shop">
            {t.homeViewCollection}
            <ArrowUpRight />
          </Link>
        </div>
      </section>
      {activeEvent === "christmas" && <ChristmasSale products={products} commerceEnabled={commerceEnabled} />}
      <section className="page-shell explore-section" id="collections">
        <Reveal>
          <div className="store-section-heading">
            <h2>{t.storeExploreTitle}</h2>
          </div>
        </Reveal>
        <div className="collection-tiles">
          {collections.map((collection, index) => (
            <Reveal key={collection.href} delay={(index + 1) as 1 | 2 | 3}>
              <Link className="collection-tile" href={collection.href}>
                <div className="collection-tile-image">
                  <Image
                    src={collection.image}
                    alt={collection.title}
                    fill
                    sizes="(max-width: 767px) 100vw, 33vw"
                  />
                </div>
                <div className="collection-tile-copy">
                  <div>
                    <h3>{collection.title}</h3>
                    <p>{collection.description}</p>
                  </div>
                  <ArrowUpRight />
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>
      <section className="page-shell editorial-section">
        <Reveal className="editorial-grid">
          <div className="editorial-image">
            <Image
              src="/images/about/courtyard-campaign.webp"
              alt={t.storeCampaignAlt}
              fill
              sizes="(max-width: 767px) 180vw, 90vw"
            />
          </div>
          <div className="editorial-copy">
            <h2>{t.storeEditorialTitle}</h2>
            <p>{t.storeEditorialDesc}</p>
            <Link className="button button-primary" href="/about">
              {t.homeOurStoryBtn}
              <ArrowUpRight />
            </Link>
          </div>
        </Reveal>
      </section>
      <section
        className="page-shell store-services"
        aria-label={t.storeServices}
      >
        <Link href="/contact">
          <Headphones />
          <h3>{t.storeCustomerService}</h3>
          <p>{t.storeCustomerServiceDesc}</p>
        </Link>
        <Link href="/terms">
          <PackageOpen />
          <h3>{t.storeReturns}</h3>
          <p>{t.storeReturnsDesc}</p>
        </Link>
        <Link href="/about">
          <BadgeCheck />
          <h3>{t.storeOriginalDesign}</h3>
          <p>{t.storeOriginalDesignDesc}</p>
        </Link>
        <Link href="/terms">
          <Truck />
          <h3>{t.storeDelivery}</h3>
          <p>{t.storeDeliveryDesc}</p>
        </Link>
      </section>
      <Testimonials />
      <section className="page-shell lookbook-section" id="lookbook">
        <Reveal>
          <div className="store-section-heading">
            <h2>{t.storeLookbookTitle}</h2>
            <p>{t.storeLookbookDesc}</p>
          </div>
        </Reveal>
        <div className="lookbook-grid">
          {looks.map((look) => (
            <Link key={look.image} href={look.href}>
              <Image
                src={look.image}
                alt={look.alt}
                fill
                sizes="(max-width: 767px) 100vw, 45vw"
              />
              <span>
                <ArrowUpRight />
              </span>
            </Link>
          ))}
        </div>
      </section>
      <div className="shirt-wall">
        {shirtRow(false)}
        {shirtRow(true)}
      </div>
      <section className="newsletter-section" id="drop-alerts">
        <div className="page-shell newsletter-grid">
          <Reveal>
            <h2>{t.homeNewsletterTitle}</h2>
            <p>{t.homeNewsletterDesc}</p>
          </Reveal>
          <Reveal delay={1}>
            <NewsletterForm />
          </Reveal>
        </div>
      </section>
    </div>
  );
}
