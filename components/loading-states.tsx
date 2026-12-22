"use client";

import { useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { usePageCopy } from "@/components/content-provider";
import { useLanguage } from "@/components/language-provider";
import { aboutCopy } from "@/data/about";
import { journalCopy } from "@/data/journal";
import { legalDocuments, type LegalDocumentId } from "@/data/legal";
import { shopCategories } from "@/data/shop-menu";
import type { TextKey } from "@/lib/i18n";

/*
 * Each public page has a skeleton built inside its own layout classes, so the arriving page lands
 * where its placeholder was. Text that is already known is shown for real; only the rest is blocked in.
 */

function LoadingStatus({ label, children, className = "" }: { children: React.ReactNode; className?: string; label: TextKey }) {
  const { t } = useLanguage();
  return (
    <section className={`loading-screen ${className}`} role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">{t[label]}</span>
      <div aria-hidden="true">{children}</div>
    </section>
  );
}

function Line({ size = "medium" }: { size?: "short" | "medium" | "long" | "full" }) {
  return <span className={`loading-block loading-line is-${size}`} />;
}

/** Stands in for words inside a real heading or paragraph, so it takes that element's line height. */
function Words({ size = "long" }: { size?: "short" | "medium" | "long" | "full" }) {
  return <span className={`loading-block loading-words is-${size}`} />;
}

function Fields({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <div className="loading-labelled-field" key={index}><Line size="short" /><div className="loading-block loading-field" /></div>
  ));
}

export function PageLoadingState({ label = "loadingPage" }: { label?: TextKey }) {
  return (
    <LoadingStatus className="page-shell page-top loading-page" label={label}>
      <header className="page-hero"><h1><Words size="medium" /></h1><p><Words /></p></header>
      <div className="loading-copy-lines"><Line size="full" /><Line size="long" /><Line size="medium" /></div>
    </LoadingStatus>
  );
}

/** The hero keeps its real stage, so the scene behind it is on screen from the first paint. */
export function HomeLoadingState() {
  return (
    <LoadingStatus className="storefront-home" label="loadingStore">
      <div className="campaign-hero" data-active-slide={0}>
        <div className="campaign-stage" data-slide={0}>
          <div className="campaign-photograph" />
          <div className="campaign-overlay" />
          <div className="campaign-inner">
            <div className="campaign-copy">
              <h1><Words /></h1>
              <p><Words size="full" /><Words size="medium" /></p>
              <div className="loading-block loading-button" />
            </div>
          </div>
        </div>
      </div>
      <div className="page-shell arrivals-section">
        <div className="store-section-heading"><h2><Words size="medium" /></h2><p><Words size="medium" /></p></div>
        <div className="collection-tabs"><span className="loading-block loading-tabs" /></div>
        <ProductGridSkeleton />
      </div>
    </LoadingStatus>
  );
}

export function AboutLoadingState() {
  const { lang } = useLanguage();
  const copy = usePageCopy("about", lang, aboutCopy[lang]);
  return (
    <LoadingStatus className="about-editorial" label="loadingPage">
      <div className="about-campaign">
        <div className="about-campaign-shade" />
        <div className="page-shell about-campaign-inner">
          <div className="about-campaign-copy">
            <h1>{copy.heroTitle}</h1>
            <p>{copy.heroDescription}</p>
            <div className="loading-block loading-button" />
          </div>
        </div>
      </div>
    </LoadingStatus>
  );
}

export function ContactLoadingState() {
  const { t } = useLanguage();
  return (
    <LoadingStatus className="page-shell contact-editorial" label="loadingPage">
      <header className="editorial-page-heading"><h1>{t.contactTitle}</h1><p>{t.contactDesc}</p></header>
      <div className="contact-editorial-grid">
        <div className="contact-message">
          <h2><Words size="medium" /></h2>
          <p><Words /></p>
          <div className="loading-form"><div className="loading-field-pair"><Fields count={2} /></div><Fields count={1} /><div className="loading-block loading-textarea" /><div className="loading-block loading-button" /></div>
        </div>
        <div className="contact-support">
          <h2><Words /></h2>
          <p><Words size="full" /><Words size="medium" /></p>
          <div className="loading-form"><Line size="medium" /><Line size="long" /><Line size="medium" /><Line size="long" /></div>
        </div>
      </div>
    </LoadingStatus>
  );
}

function JournalCardsSkeleton({ count }: { count: number }) {
  return (
    <div className="journal-card-grid">
      {Array.from({ length: count }, (_, index) => (
        <div className="journal-card" key={index}>
          <div className="loading-block loading-photo is-portrait" />
          <div className="loading-card-copy"><Line size="short" /><Line size="long" /><Line size="full" /></div>
        </div>
      ))}
    </div>
  );
}

export function JournalLoadingState() {
  const { lang } = useLanguage();
  const copy = usePageCopy("journal", lang, journalCopy[lang]);
  return (
    <LoadingStatus className="page-shell journal-page" label="loadingPage">
      <header className="editorial-page-heading"><h1>{copy.title}</h1><p>{copy.description}</p></header>
      <div className="journal-filters">{[0, 1, 2, 3].map((index) => <span className="loading-block loading-filter" key={index} />)}</div>
      <div className="journal-feature">
        <div className="loading-block loading-photo is-feature" />
        <div className="journal-feature-copy">
          <h2><Words /><Words size="medium" /></h2>
          <p><Words size="full" /><Words size="medium" /></p>
          <div className="loading-block loading-button" />
        </div>
      </div>
      <div className="journal-stories-section"><h2>{copy.latest}</h2><JournalCardsSkeleton count={3} /></div>
    </LoadingStatus>
  );
}

export function ArticleLoadingState() {
  return (
    <LoadingStatus className="page-shell journal-article-page" label="loadingPage">
      <Line size="short" />
      <div className="journal-article-heading"><h1><Words /><Words size="medium" /></h1><p className="journal-article-lead"><Words size="full" /><Words size="medium" /></p></div>
      <div className="loading-block loading-photo is-article" />
      <div className="loading-article-copy"><Line size="full" /><Line size="full" /><Line size="long" /><Line size="full" /><Line size="medium" /></div>
    </LoadingStatus>
  );
}

export function LegalLoadingState({ document: documentId }: { document: LegalDocumentId }) {
  const { lang } = useLanguage();
  const doc = usePageCopy(documentId, lang, legalDocuments[documentId][lang]);
  return (
    <LoadingStatus className="page-shell page-top legal-page" label="loadingPage">
      <header className="page-hero"><span className="eyebrow"><Words size="full" /></span><h1>{doc.title}</h1><p>{doc.lead}</p></header>
      <div className="legal-layout">
        <div className="legal-toc"><div className="loading-card-copy">{[0, 1, 2, 3, 4, 5].map((index) => <Line key={index} size={index % 2 ? "medium" : "long"} />)}</div></div>
        <div className="legal-sections">
          {[0, 1, 2].map((index) => <div className="legal-section" key={index}><h2><Words size="medium" /></h2><p><Words size="full" /><Words size="full" /><Words size="medium" /></p></div>)}
        </div>
      </div>
    </LoadingStatus>
  );
}

export function ProductGridSkeleton() {
  return (
    <div className="product-grid">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
        <div className="product-card" key={index}>
          <div className="loading-block loading-photo is-portrait" />
          <div className="loading-card-copy"><Line size="long" /><Line size="short" /></div>
        </div>
      ))}
    </div>
  );
}

export function ShopLoadingState() {
  const { t } = useLanguage();
  const params = useSearchParams();
  const category = shopCategories.find((item) => item.id === params.get("category"));
  // A saved list may be empty, and upcoming categories are editorial screens.
  // Avoid showing a product grid that those destinations will not contain.
  if (params.get("saved") === "1") return (
    <LoadingStatus className="page-shell page-top shop-page loading-page" label="loadingCollection">
      <div className="wishlist-page"><div className="wishlist-heading"><h1>{t.storeWishlist}</h1></div><div className="loading-copy-lines"><Line size="medium" /><Line size="short" /></div></div>
    </LoadingStatus>
  );
  if (category && category.id !== "tees") return (
    <LoadingStatus className="page-shell page-top shop-page loading-page" label="loadingCollection">
      <div className="category-preview">
        <div className="shop-breadcrumb"><span>{t.navShop}</span><span>/</span><span>{t[category.labelKey]}</span></div>
        <div className="category-preview-layout">
          <div className="category-preview-copy"><h1>{t[category.labelKey]}</h1><p><Words size="full" /><Words size="medium" /></p><div className="loading-block loading-button" /></div>
          <div className="loading-block loading-photo is-landscape" />
        </div>
      </div>
    </LoadingStatus>
  );
  return (
    <LoadingStatus className="page-shell page-top shop-page loading-page" label="loadingCollection">
      <header className="page-hero">
        <span className="eyebrow">{t.shopHeroEyebrow}</span>
        <h1>{params.get("collection") ? <Words size="medium" /> : category ? t[category.labelKey] : t.shopHeroTitle}</h1>
        <p>{params.get("collection") ? <Words /> : t.shopHeroDesc}</p>
      </header>
      <div className="catalog-filters">
        <div className="catalog-filter-top">
          {["catalog-control catalog-category", "catalog-search-control", "catalog-control catalog-sort"].map((name) => <div className={name} key={name}><Fields count={1} /></div>)}
        </div>
        <div className="catalog-filter-bottom"><span className="loading-block loading-tabs" /></div>
      </div>
      <p className="result-count"><Words size="short" /></p>
      <ProductGridSkeleton />
    </LoadingStatus>
  );
}

export function ProductLoadingState({ comingSoon = false }: { comingSoon?: boolean }) {
  return (
    <LoadingStatus className="page-shell page-top product-page loading-page" label="loadingProduct">
      <Line size="short" />
      <div className="loading-product-detail">
        <div className="loading-block loading-product-portrait" />
        <div className="loading-product-panel">
          <div className="loading-block loading-product-title" />
          <Line size="short" />
          <div className="loading-copy-lines"><Line size="full" /><Line size="long" /></div>
          <div className="loading-size-options">{[0, 1, 2, 3].map((index) => <span className="loading-block" key={index} />)}</div>
          <div className="loading-block loading-button is-wide" />
          {!comingSoon && <div className="loading-block loading-button is-wide" />}
        </div>
      </div>
    </LoadingStatus>
  );
}

/** `embedded` sits under the cart's own heading while this browser's saved cart is read. */
export function CartLoadingState({ embedded = false }: { embedded?: boolean }) {
  const { t } = useLanguage();
  const lines = (
    <div className="loading-cart-layout">
      <div className="loading-cart-lines">
        {[0, 1].map((index) => (
          <div className="loading-cart-line" key={index}>
            <div className="loading-block loading-cart-image" />
            <div className="loading-cart-copy"><Line size="long" /><Line size="short" /><div className="loading-block loading-quantity" /></div>
          </div>
        ))}
      </div>
      <div className="loading-cart-summary"><Line size="medium" /><div className="loading-summary-row"><Line size="short" /><Line size="short" /></div><div className="loading-block loading-button is-wide" /></div>
    </div>
  );
  if (embedded) return <LoadingStatus className="loading-data-section" label="loadingCart">{lines}</LoadingStatus>;
  return (
    <LoadingStatus className="page-shell page-top cart-page loading-page" label="loadingCart">
      <div className="store-cart"><header className="cart-heading"><div><h1>{t.cartTitle}</h1></div></header>{lines}</div>
    </LoadingStatus>
  );
}

function CheckoutPanelSkeleton() {
  return (
    <div className="checkout-form panel loading-checkout-panel">
      <h2><Words size="medium" /></h2>
      <p><Words size="full" /><Words size="medium" /></p>
      <div className="loading-copy-lines"><Line size="full" /><Line size="full" /></div>
      <div className="loading-block loading-button is-wide" />
    </div>
  );
}

export function CheckoutLoadingState({ embedded = false }: { embedded?: boolean }) {
  const { t } = useLanguage();
  if (embedded) return <LoadingStatus label="loadingCheckoutDetails"><CheckoutPanelSkeleton /></LoadingStatus>;
  return (
    <LoadingStatus className="checkout-page" label="loadingCheckoutDetails">
      <div className="checkout-shell"><header className="checkout-header"><div><h1>{t.checkoutTitle}</h1></div></header><CheckoutPanelSkeleton /></div>
    </LoadingStatus>
  );
}

/** The result is not known yet, so nothing here suggests that a payment went through. */
export function OrderStatusLoadingState() {
  return <LoadingStatus className="checkout-page" label="loadingPage"><div className="checkout-shell"><CheckoutPanelSkeleton /></div></LoadingStatus>;
}

export function AuthLoadingState({ compact = false, titleKey, descriptionKey, fields = 1 }: { compact?: boolean; titleKey?: TextKey; descriptionKey?: TextKey; fields?: number } = {}) {
  const { t } = useLanguage();
  return (
    <AuthShell compact={compact} titleKey={titleKey} descriptionKey={descriptionKey}>
      <div role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">{t[compact ? "loadingMemberAccess" : "loadingAuth"]}</span>
        <div className="loading-form" aria-hidden="true">
          {!titleKey && <div className="auth-heading"><h1><Words size="medium" /></h1><p><Words /></p></div>}
          {titleKey === "loginTitle" && <div className="loading-block loading-button is-wide" />}
          <Fields count={fields} />
          <div className="loading-block loading-button is-wide" />
        </div>
      </div>
    </AuthShell>
  );
}

export function LaunchLoadingState() { return <PageLoadingState label="loadingLaunch" />; }

export function DashboardLoadingState() {
  return (
    <LoadingStatus className="dashboard-loading panel" label="loadingDashboard">
      <div className="loading-dashboard-heading"><Line size="medium" /><div className="loading-block loading-button" /></div>
      <div className="loading-dashboard-table">{[0, 1, 2, 3].map((index) => <div key={index}><span className="loading-block loading-dashboard-icon" /><Line size="long" /><Line size="short" /></div>)}</div>
    </LoadingStatus>
  );
}
