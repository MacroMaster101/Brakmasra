import type { CartLine } from "@/lib/cart";
import type { translations } from "@/lib/i18n";
import { priceInCurrency } from "@/lib/product-pricing";
import type { StoreCurrency } from "@/lib/currency";
import { cartSubtotalInCurrency, isConverted } from "@/lib/cart-currency";
import { formatMoney } from "@/lib/cart";

/** Longer carts are cut short, because WhatsApp drops links that are too long. */
const MAX_LISTED_LINES = 15;

type Words = Pick<(typeof translations)["en"], "waOrderHello" | "waOrderTotal" | "waOrderMore" | "waOrderDetails">;
type Order = { lines: CartLine[]; currency: StoreCurrency; usdRate: number | null; origin: string; t: Words };

/** The message a customer sends to order without card payment: every item, the total, and blanks for delivery. */
export function whatsappOrderMessage({ lines, currency, usdRate, origin, t }: Order) {
  const listed = lines.slice(0, MAX_LISTED_LINES).map((line, index) => {
    const unit = priceInCurrency(line.unitPrice, line.currency, currency, usdRate, line.prices);
    const price = unit === null ? formatMoney(line.unitPrice * line.quantity, line.currency) : `${isConverted(line, currency) ? "≈ " : ""}${formatMoney(unit * line.quantity, currency)}`;
    const options = [line.size, line.color].filter(Boolean).join(" / ");
    return [
      `${index + 1}. ${line.name}`,
      `   ${[options, `x${line.quantity}`, price].filter(Boolean).join(" | ")}`,
      `   ${origin}/shop/${encodeURIComponent(line.slug)}`,
    ].join("\n");
  });
  if (lines.length > MAX_LISTED_LINES) listed.push(t.waOrderMore(lines.length - MAX_LISTED_LINES));
  const total = cartSubtotalInCurrency(lines, currency, usdRate);
  return [
    t.waOrderHello,
    listed.join("\n"),
    ...(total === null ? [] : [`${t.waOrderTotal}: ${lines.some((line) => isConverted(line, currency)) ? "≈ " : ""}${formatMoney(total, currency)}`]),
    t.waOrderDetails,
  ].join("\n\n");
}
