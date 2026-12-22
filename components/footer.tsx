"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUp, Mail } from "lucide-react";
import { site } from "@/data/site";
import { useLanguage } from "@/components/language-provider";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { InstagramIcon, TikTokIcon, XIcon } from "@/components/social-icons";
import { LanguageSwitcher } from "@/components/language-switcher";
import { NewsletterForm } from "@/components/newsletter-form";
import {
  CurrencySwitcher,
  CurrencyConversionNote,
} from "@/components/currency-switcher";

function scrollToTop() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
}

/** YouTube glyph (Simple Icons). Kept here: the footer is the one place the channel is linked. */
function YouTubeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z"
      />
    </svg>
  );
}

export type FooterPaymentNote = "launch" | "chat" | null;

export function Footer({ paymentNote = "launch" }: { paymentNote?: FooterPaymentNote } = {}) {
  const { t } = useLanguage();
  // The WhatsApp chat lives in the floating button on every page, so the footer links the channel.
  const socials = [
    { href: "https://www.youtube.com/@Brakmasra", label: "YouTube", title: t.footerChannelTitle, Icon: YouTubeIcon },
    { href: site.profiles.tiktok, label: "TikTok", title: t.footerTikTokTitle, Icon: TikTokIcon },
    { href: site.profiles.instagram, label: "Instagram", title: t.footerInstagramTitle, Icon: InstagramIcon },
    { href: site.profiles.x, label: "X", title: t.footerXTitle, Icon: XIcon },
    { href: site.profiles.whatsappChannel, label: t.footerWaChannelTitle, title: t.footerWaChannelTitle, Icon: WhatsAppIcon },
  ];
  const columns = [
    {
      title: t.storeInformation,
      links: [
        { label: t.navAbout, href: "/about" },
        { label: t.navBlog, href: "/blog" },
        { label: t.navContact, href: "/contact" },
        { label: t.navMyProfile, href: "/account" },
        { label: t.legalTerms, href: "/terms" },
      ],
    },
    {
      title: t.storeQuickShop,
      links: [
        { label: t.storeAllTees, href: "/shop" },
        { label: t.storeBlackTees, href: "/shop?color=black" },
        { label: t.storeWhiteTees, href: "/shop?color=white" },
        { label: t.storeSaved, href: "/shop?saved=1" },
      ],
    },
    {
      title: t.storeCustomerServices,
      links: [
        { label: t.footerOrderSupport, href: "/contact" },
        { label: t.storeDelivery, href: "/terms" },
        { label: t.legalPrivacy, href: "/privacy" },
        { label: t.storeReturns, href: "/terms" },
      ],
    },
  ];
  return (
    <footer className="site-footer fashion-footer">
      <div className="footer-shell">
        <div className="footer-grid">
          <div className="footer-intro">
            <Link href="/" className="footer-brand">
              <span className="brand-image">
                <Image
                  src="/images/logo.png"
                  alt={t.footerEmblemAlt}
                  width={40}
                  height={40}
                />
              </span>
              <span>BRAKMASRA</span>
            </Link>
            <p>{t.brandSummary}</p>
            <a className="footer-email" href={`mailto:${site.supportEmail}`}>
              <Mail aria-hidden="true" />
              <span>{site.supportEmail}</span>
            </a>
            <div className="footer-social">
              {socials.map(({ href, label, title, Icon }) => (
                <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} data-tip={title}>
                  <Icon />
                </a>
              ))}
            </div>
          </div>
          {columns.map((column) => (
            <nav
              key={column.title}
              className="footer-col"
              aria-label={column.title}
            >
              <h2>{column.title}</h2>
              {column.links.map((link) => (
                <Link key={link.label} href={link.href}>
                  {link.label}
                </Link>
              ))}
            </nav>
          ))}
          <div className="footer-newsletter">
            <h2>{t.storeFooterNewsletter}</h2>
            <p>{t.homeNewsletterDesc}</p>
            <NewsletterForm compact />
          </div>
        </div>
        <p className="footer-wordmark" aria-hidden="true">BRAKMASRA</p>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} {t.footerCopyright}
          </span>
          <div className="footer-preferences">
            <LanguageSwitcher placement="up" />
            <CurrencySwitcher placement="up" />
          </div>
          {paymentNote && (
            <span className="footer-payment-note">
              {paymentNote === "chat" ? t.storePaymentChat : t.storePaymentLaunch}
            </span>
          )}
          <button
            type="button"
            className="icon-button footer-up"
            onClick={scrollToTop}
            aria-label={t.backToTop}
          >
            <ArrowUp />
          </button>
        </div>
        <CurrencyConversionNote attribution />
      </div>
    </footer>
  );
}
