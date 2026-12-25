import type { CartLine } from "@/lib/cart";
import { type StoreCurrency } from "@/lib/currency";
import { priceInCurrency } from "@/lib/product-pricing";
/** True when an amount shown in `currency` comes from today's exchange rate instead of a set price. */
export function isConverted(line: CartLine, currency: StoreCurrency) {
  return line.currency !== currency && line.prices?.[currency] === undefined;
}

/** Convert each unit before multiplication, matching the checkout line amounts. */
export function cartSubtotalInCurrency(lines: CartLine[], currency: StoreCurrency, rate: number | null) {
  let total = 0;
  for (const line of lines) {
    const unit = priceInCurrency(line.unitPrice, line.currency, currency, rate, line.prices);
    if (unit === null) return null;
    total += unit * line.quantity;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}
