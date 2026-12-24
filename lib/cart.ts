import type { CurrencyPrices } from "@/lib/product-pricing";
export type CartLine = {
  productId: string;
  slug: string;
  name: string;
  image: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
  currency: string;
  prices?: CurrencyPrices;
};

export const cartKey = "brakmasra-cart-v1";
const MAX_STORED_LINES = 100;

/** A photo shipped with the site, or one uploaded in the Control Room. */
function isCartImage(image: string) {
  return image.startsWith("/images/") || /^https:\/\/[^/?#]+\/storage\/v1\/object\/public\/product-images\//.test(image);
}

function isCartLine(value: unknown): value is CartLine {
  if (!value || typeof value !== "object") return false;
  const line = value as Partial<CartLine>;
  return typeof line.productId === "string"
    && typeof line.slug === "string"
    && typeof line.name === "string"
    && typeof line.image === "string"
    && isCartImage(line.image)
    && typeof line.size === "string"
    && typeof line.color === "string"
    && Number.isInteger(line.quantity)
    && Number(line.quantity) >= 1
    && Number(line.quantity) <= 10
    && Number.isSafeInteger(line.unitPrice)
    && Number(line.unitPrice) >= 0
    && typeof line.currency === "string"
    && /^[A-Z]{3}$/.test(line.currency);
}

export function parseStoredCart(value: string | null): CartLine[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.length > MAX_STORED_LINES || !parsed.every(isCartLine)) {
      return [];
    }
    return parsed;
  } catch {
    return [];
  }
}

export function cartCount(lines: CartLine[]) {
  return lines.reduce((total, line) => total + line.quantity, 0);
}

export function cartSubtotal(lines: CartLine[]) {
  return lines.reduce((total, line) => total + line.quantity * line.unitPrice, 0);
}

export function formatMoney(amount: number, currency = "LKR") {
  return new Intl.NumberFormat("en-LK", { style: "currency", currency }).format(amount / 100);
}

/** The cart after buying `bought`: anything added since the payment began stays. */
export function withoutPurchased(lines: CartLine[], bought: Pick<CartLine, "productId" | "size" | "color" | "quantity">[]) {
  const keyOf = (line: Pick<CartLine, "productId" | "size" | "color">) => JSON.stringify([line.productId, line.size, line.color]);
  const paid = new Map<string, number>();
  for (const line of bought) paid.set(keyOf(line), (paid.get(keyOf(line)) ?? 0) + line.quantity);
  return lines.flatMap((line) => {
    const key = keyOf(line);
    const taken = Math.min(line.quantity, paid.get(key) ?? 0);
    paid.set(key, (paid.get(key) ?? 0) - taken);
    return taken === line.quantity ? [] : [{ ...line, quantity: line.quantity - taken }];
  });
}
