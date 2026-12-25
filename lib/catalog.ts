import { products as catalog, type Product, type ProductCopy } from "@/data/products";
import { optionKey } from "@/lib/product-options";
import type { CartLine } from "@/lib/cart";
import type { Language } from "@/lib/i18n";

export const MAX_LINE_QUANTITY = 10;

export function findProduct(slug: string, list: Product[] = catalog): Product | undefined {
  return list.find((product) => product.slug === slug);
}

export function searchProducts(query: string, list: Product[] = catalog): Product[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return list;
  return list.filter((product) =>
    `${product.name} ${product.description} ${product.si?.description ?? ""}`.toLowerCase().includes(needle),
  );
}

/** The home page shows at most this many products: two full rows of the four-column grid. */
export const HOME_PRODUCT_LIMIT = 8;

/** Products picked for the home page, in shop order; the first ones in the shop when none are picked. */
export function homeProducts(list: Product[]): Product[] {
  const picked = list.filter((product) => product.featured);
  return (picked.length ? picked : list).slice(0, HOME_PRODUCT_LIMIT);
}

/** Description, fabric, and care text in the requested language, falling back to English. */
export function productCopy(product: Product, lang: Language): ProductCopy {
  const localized = lang === "si" ? product.si : undefined;
  return localized ?? { description: product.description, fabric: product.fabric, care: product.care };
}

/** Pieces left of one size and colour. */
export function variantStock(product: Product, size: string, color: string) {
  return product.variantStock ? product.variantStock[optionKey(size, color)] ?? 0 : product.stock;
}

/** Pieces left of a size, in the chosen colour or, before one is chosen, in any colour. */
export function sizeStock(product: Product, size: string, color: string) {
  const colors = color || !product.colors.length ? [color] : product.colors;
  return Math.max(...colors.map((item) => variantStock(product, size, item)));
}

export type VariantChoice = { size: string; color: string; quantity: number };

/** Builds a cart line only for a real, photographed, in-stock variant; otherwise null. */
export function toCartLine(product: Product, choice: VariantChoice): CartLine | null {
  const sizeOk = product.sizes.length ? product.sizes.includes(choice.size) : choice.size === "";
  const colorOk = product.colors.length ? product.colors.includes(choice.color) : choice.color === "";
  const maxQuantity = Math.min(MAX_LINE_QUANTITY, variantStock(product, choice.size, choice.color));
  const quantityOk = Number.isInteger(choice.quantity) && choice.quantity >= 1 && choice.quantity <= maxQuantity;
  const image = product.images[0];
  if (!sizeOk || !colorOk || !quantityOk || !image) return null;

  return {
    productId: product.id,
    slug: product.slug,
    name: product.name,
    image,
    size: choice.size,
    color: choice.color,
    quantity: choice.quantity,
    unitPrice: product.price,
    currency: product.currency,
    prices: product.prices,
  };
}
