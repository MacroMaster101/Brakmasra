"use client";

import { useCurrency } from "@/components/currency-provider";
import { useLanguage } from "@/components/language-provider";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { whatsappLink, withWhatsAppMessage } from "@/data/site";
import type { CartLine } from "@/lib/cart";
import { whatsappOrderMessage } from "@/lib/whatsapp-order";

/** Opens WhatsApp with the whole order typed out. The customer reads it and presses send. */
export function WhatsAppOrder({ lines }: { lines: CartLine[] }) {
  const { t } = useLanguage();
  const { currency = "LKR", usdRate = null } = useCurrency();
  if (!whatsappLink || !lines.length) return null;
  const message = () => whatsappOrderMessage({ lines, currency, usdRate, origin: window.location.origin, t });

  return (
    <a
      className="button whatsapp-order full"
      href={whatsappLink}
      target="_blank"
      rel="noopener noreferrer"
      // Written at the press, so the link always carries the cart as it is now.
      onPointerDown={(event) => { event.currentTarget.href = withWhatsAppMessage(whatsappLink!, message()); }}
      onClick={(event) => { event.currentTarget.href = withWhatsAppMessage(whatsappLink!, message()); }}
    >
      <WhatsAppIcon />{t.waOrderButton}
    </a>
  );
}
