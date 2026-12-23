"use client";

import { usePathname, useSelectedLayoutSegments } from "next/navigation";
import { useEffect } from "react";

import { BackgroundMusic } from "@/components/background-music";
import { ChristmasLights } from "@/components/christmas-lights";
import { CartProvider, type CartPrice } from "@/components/cart-provider";
import { ContentScope } from "@/components/content-provider";
import { CurrencyProvider } from "@/components/currency-provider";
import { EventDecorations } from "@/components/event-decorations";
import { FloatingActions } from "@/components/floating-actions";
import { Footer, type FooterPaymentNote } from "@/components/footer";
import { Header } from "@/components/header";
import { LanguageProvider } from "@/components/language-provider";
import { ScrollRestoration } from "@/components/scroll-restoration";
import { Tooltips } from "@/components/tooltips";
import type { Language } from "@/lib/i18n";
import type { StoreCurrency } from "@/lib/currency";
import type { MemberSummary } from "@/lib/member";
import { FOCUSED_AUTH_PATHS, pagePathname } from "@/lib/page-path";
import { musicTrack, SITE_EVENTS, type SiteEventId } from "@/lib/site-events";
import { applyThemePreference } from "@/lib/theme-preference";
import type { ShopMenu } from "@/data/shop-menu";

export function SiteFrame({
  children,
  accountDialog,
  initialLang,
  initialCurrency,
  usdRate,
  launchMode,
  paymentNote = "launch",
  activeEvent,
  member,
  shopMenu,
  catalogPrices,
}: Readonly<{
  children: React.ReactNode;
  /** Profile, orders and settings, open over the page. */
  accountDialog?: React.ReactNode;
  initialLang: Language;
  initialCurrency: StoreCurrency;
  usdRate: number | null;
  launchMode: boolean;
  /** Footer line about how to pay: before launch, WhatsApp orders, or none once card payment is open. */
  paymentNote?: FooterPaymentNote;
  activeEvent: SiteEventId | null;
  member: MemberSummary | null;
  shopMenu: ShopMenu;
  catalogPrices?: CartPrice[];
}>) {
  const pathname = pagePathname(usePathname(), useSelectedLayoutSegments());
  const isFocusedAuthPage = FOCUSED_AUTH_PATHS.has(pathname);
  const isDashboard = pathname === "/admin" || pathname.startsWith("/admin/");
  // An open tab returns to the visitor's own theme when an event ends.
  useEffect(applyThemePreference, [activeEvent]);

  return (
    <ContentScope pathname={pathname}>
    <LanguageProvider initialLang={initialLang}>
      <CurrencyProvider
        initialCurrency={initialCurrency}
        usdRate={usdRate}
        commerceEnabled={!launchMode}
      >
        <CartProvider prices={catalogPrices}>
          <ScrollRestoration />
          <Tooltips />
          {!isFocusedAuthPage && !isDashboard && (
            <Header commerceEnabled={!launchMode} member={member} shopMenu={shopMenu} eventBanner={SITE_EVENTS.find(({ id }) => id === activeEvent)?.bannerKey} decoration={activeEvent === "christmas" && <ChristmasLights />} />
          )}
          {activeEvent && !isFocusedAuthPage && !isDashboard && <EventDecorations event={activeEvent} />}
          {!isFocusedAuthPage && !isDashboard && <BackgroundMusic src={musicTrack(activeEvent)} event={activeEvent} />}
          <main
            id="content"
            className={isFocusedAuthPage ? "auth-main" : isDashboard ? "dashboard-main" : undefined}
          >
            {children}
          </main>
          {accountDialog}
          {!isFocusedAuthPage && !isDashboard && <Footer paymentNote={paymentNote} />}
          {/* Staff screens skip the customer chat button. */}
          {!isFocusedAuthPage && !isDashboard && (
            <FloatingActions showWhatsApp={!pathname.startsWith("/admin")} />
          )}
        </CartProvider>
      </CurrencyProvider>
    </LanguageProvider>
    </ContentScope>
  );
}
