import type { Metadata, Viewport } from "next";
import { Afacad, Noto_Sans_Sinhala } from "next/font/google";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import "./globals.css";
import "./storefront.css";
import "./storefront-navigation.css";
import "./storefront-auth.css";
import "./storefront-typography.css";
import "./storefront-about.css";
import "./storefront-editorial.css";
import "./storefront-shop.css";
import "./storefront-search.css";
import "./storefront-wishlist.css";
import "./storefront-cart.css";
import "./storefront-product.css";
import { ContentProvider } from "@/components/content-provider";
import { getPublicContent } from "@/lib/content";
import { getActiveEvent } from "@/lib/site-event-state";
import { isDarkOnlyEvent, SITE_EVENTS } from "@/lib/site-events";
import "./control-room.css";
import "./storefront-loading.css";
import "./storefront-visibility.css";
import "./storefront-sections.css";
import "./storefront-not-found.css";
import "./control-room-workspace.css";
import "./storefront-events.css";
import "./storefront-splash.css";
import "./storefront-fit.css";
import "./storefront-account.css";
import { SiteFrame } from "@/components/site-frame";
import { SplashScreen } from "@/components/splash-screen";
import { site } from "@/data/site";
import { getSiteUrl } from "@/lib/auth";
import { launchMode } from "@/lib/features";
import { chatOrders } from "@/lib/chat-orders";
import { LANGUAGE_COOKIE, parseLanguage } from "@/lib/i18n";
import { CURRENCY_COOKIE, parseCurrency } from "@/lib/currency";
import { getUsdRate } from "@/lib/exchange-rates";
import { getCatalog } from "@/lib/store";
import { buildShopMenu } from "@/data/shop-menu";
import { getCurrentMember, memberSummary } from "@/lib/member";
import { defaultTitle, socialMetadata } from "@/lib/seo";
import { splashScript } from "@/lib/splash";
import { headerScrollScript } from "@/lib/scroll-position";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";

// Self-hosted Sinhala face. Only the Sinhala subset ships, so Latin text keeps
// the system stack, and the file downloads only when Sinhala glyphs render.
const notoSinhala = Noto_Sans_Sinhala({
  subsets: ["sinhala"],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--font-sinhala",
});
const storefrontFont = Afacad({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-store",
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: { default: defaultTitle, template: `%s | ${site.name}` },
  description: site.description,
  applicationName: site.name,
  ...socialMetadata(defaultTitle, site.description),
};

export async function generateViewport(): Promise<Viewport> {
  const base = { width: "device-width", initialScale: 1 };
  // Some events always show dark, so a phone's browser bar must not stay light.
  const activeEvent = await getActiveEvent();
  const event = SITE_EVENTS.find(({ id }) => id === activeEvent);
  if (event && !event.lightThemeColor) return { ...base, colorScheme: "dark", themeColor: event.themeColor };
  return {
    ...base,
    colorScheme: "light dark",
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: event?.lightThemeColor ?? "#fafafa" },
      { media: "(prefers-color-scheme: dark)", color: event?.themeColor ?? "#111112" },
    ],
  };
}

export default async function RootLayout({
  children,
  account,
}: Readonly<{ children: React.ReactNode; account: React.ReactNode }>) {
  await connection();
  const preferences = await cookies();
  const lang = parseLanguage(preferences.get(LANGUAGE_COOKIE)?.value);
  const currency = parseCurrency(preferences.get(CURRENCY_COOKIE)?.value);
  const usdRate = launchMode ? null : await getUsdRate();
  const [currentMember, catalog, content, activeEvent] = await Promise.all([getCurrentMember(), getCatalog(), getPublicContent(), getActiveEvent()]);
  const member = memberSummary(currentMember);
  const shopMenu = buildShopMenu(catalog);
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang={lang}
      className={`${notoSinhala.variable} ${storefrontFont.variable}`}
      data-scroll-behavior="smooth"
      data-event={activeEvent ?? undefined}
      data-event-theme={isDarkOnlyEvent(activeEvent) ? "dark" : undefined}
      suppressHydrationWarning
    >
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `try{var root=document.documentElement,theme=localStorage.getItem('brakmasra_theme');root.dataset.theme=root.dataset.eventTheme==='dark'?'dark':theme==='light'||theme==='dark'?theme:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch(e){}`,
          }}
        />
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: splashScript + headerScrollScript }} />
      </head>
      <body>
        <SplashScreen event={activeEvent} />
        <ContentProvider content={content}>
        <SiteFrame
          accountDialog={account}
          initialLang={lang}
          initialCurrency={currency}
          usdRate={usdRate}
          launchMode={launchMode}
          paymentNote={launchMode ? "launch" : chatOrders() ? "chat" : null}
          activeEvent={activeEvent}
          member={member}
          shopMenu={shopMenu}
          catalogPrices={catalog.map(({ id, price, currency, prices }) => ({ id, price, currency, prices }))}
        >
          {children}
        </SiteFrame>
        </ContentProvider>
        {process.env.VERCEL === "1" && (
          <>
            <SpeedInsights />
            <Analytics />
          </>
        )}
      </body>
    </html>
  );
}
