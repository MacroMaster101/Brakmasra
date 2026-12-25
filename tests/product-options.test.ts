import { describe, expect, it } from "vitest";
import { isConverted } from "@/lib/cart-currency";
import { sizeStock, toCartLine } from "@/lib/catalog";
import { colorLabel, compareSizes } from "@/lib/product-options";
import { productFromRow, type ProductRow } from "@/lib/store-mapping";

const row = (variants: ProductRow["product_variants"]): ProductRow => ({
  id: "p", slug: "p", name: "P", description: "d", currency: "LKR", price_minor: 1000, fabric: null, care: [], category: null, badge: null,
  coming_soon: false, featured: false, si_description: null, si_fabric: null, si_care: [], product_variants: variants,
  product_images: [{ url: "/images/a.webp", alt_text: null, position: 0 }],
});

describe("product options", () => {
  it("orders sizes from small to large, whichever row was edited last", () => {
    expect(["One size", "XL", "XXL", "S", "3XL", "M", "XS", "L"].sort(compareSizes)).toEqual(["XS", "S", "M", "L", "XL", "XXL", "3XL", "One size"]);
    expect(["40", "9", "38"].sort(compareSizes)).toEqual(["9", "38", "40"]);
    const variants = ["S", "XL", "2XL", "L", "M"].map((size) => ({ size, color: "Black", inventory: 2, active: true }));
    expect(productFromRow(row(variants), undefined).sizes).toEqual(["S", "M", "L", "XL", "2XL"]);
  });
  it("refuses a size with no stock left, and more than that size has", () => {
    const product = productFromRow(row([{ size: "S", color: "Black", inventory: 0, active: true }, { size: "M", color: "Black", inventory: 3, active: true }]), undefined);
    expect(sizeStock(product, "S", "")).toBe(0);
    expect(toCartLine(product, { size: "S", color: "Black", quantity: 1 })).toBeNull();
    expect(toCartLine(product, { size: "M", color: "Black", quantity: 4 })).toBeNull();
    expect(toCartLine(product, { size: "M", color: "Black", quantity: 3 })?.quantity).toBe(3);
  });
  it("marks converted prices, not set ones", () => {
    const line = toCartLine(productFromRow(row([{ size: null, color: null, inventory: 1, active: true }]), undefined), { size: "", color: "", quantity: 1 })!;
    expect(isConverted(line, "USD")).toBe(true);
    expect(isConverted(line, "LKR")).toBe(false);
    expect(isConverted({ ...line, prices: { USD: 500 } }, "USD")).toBe(false);
  });
  it("shows known colours in Sinhala and keeps the rest", () => {
    expect(colorLabel("Washed black", "si")).toBe("සේදූ කළු");
    expect(colorLabel("Teal", "si")).toBe("Teal");
    expect(colorLabel("Black", "en")).toBe("Black");
  });
});
