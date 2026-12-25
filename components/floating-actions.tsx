"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { whatsappLink, withWhatsAppMessage } from "@/data/site";

/** Floating bottom-right WhatsApp chat button; renders only when a WhatsApp contact is configured. */
export function FloatingActions({ showWhatsApp = true }: { showWhatsApp?: boolean }) {
  const { t } = useLanguage();
  // True while the footer or a product's order form is on screen. The button hides then,
  // unless the window is wide enough for it to sit beside the page, so it never covers them.
  const [docked, setDocked] = useState(false);
  const pathname = usePathname();
  const chatLink = showWhatsApp && whatsappLink ? withWhatsAppMessage(whatsappLink, t.whatsappMessage) : null;
  const enabled = chatLink !== null;

  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      setDocked(visible.size > 0);
    });
    const find = () => document.querySelectorAll(".site-footer, .pdp-buy-form").forEach((element) => observer.observe(element));
    find();
    // A page opened from a link shows its loading outline first, so the order form arrives later.
    const arrivals = new MutationObserver(find);
    arrivals.observe(document.body, { childList: true, subtree: true });
    return () => { arrivals.disconnect(); observer.disconnect(); setDocked(false); };
  }, [enabled, pathname]);

  if (!chatLink) return null;

  return (
    <div className={`floating-actions${docked ? " is-docked" : ""}`}>
      <a
        className="whatsapp-button"
        href={chatLink}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t.whatsappLabel}
      >
        <span className="whatsapp-ripple" aria-hidden="true" />
        <span className="whatsapp-ripple" aria-hidden="true" />
        <WhatsAppIcon />
      </a>
    </div>
  );
}
