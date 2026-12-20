import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withWhatsAppMessage } from "@/data/site";
import { parseStoredCart, type CartLine } from "@/lib/cart";
import { translations } from "@/lib/i18n";
import { whatsappOrderMessage } from "@/lib/whatsapp-order";
import { bestDiscount } from "@/lib/product-pricing";

const state = vi.hoisted(() => ({ hydrated: true, lines: [] as CartLine[], update: vi.fn(), remove: vi.fn() }));
vi.mock("@/data/site", async (original) => ({ ...(await original<typeof import("@/data/site")>()), whatsappLink: "https://wa.me/94770000000" }));
vi.mock("@/components/cart-provider", () => ({ useCart: () => state }));
vi.mock("@/components/language-provider", () => ({ useLanguage: () => ({ t: translations.en, lang: "en" }) }));
vi.mock("@/components/currency-provider", () => ({ useCurrency: () => ({ currency: "LKR", usdRate: null, formatPrice: (amount: number) => String(amount) }) }));
vi.mock("@/components/currency-switcher", () => ({ CurrencyConversionNote: () => null }));
import { CartView } from "@/components/cart-view";
import { ChatCheckout } from "@/components/checkout-form";

const line: CartLine = { productId: "a", slug: "paradise-lost-tee", name: "Paradise Lost Tee", image: "/images/models/paradise-lost.webp", size: "L", color: "White", quantity: 2, unitPrice: 250000, currency: "LKR" };
const order = (lines: CartLine[], t = translations.en) => whatsappOrderMessage({ lines, currency: "LKR", usdRate: null, origin: "https://shop.test", t });

describe("ordering on WhatsApp", () => {
  beforeEach(() => { state.lines = [line]; });

  it("lists every item with its options, quantity, price and link, then the total", () => {
    const message = order([line, { ...line, productId: "b", slug: "ruthless-tee", name: "Ruthless Tee", color: "Black", quantity: 1 }]);
    expect(message).toContain("1. Paradise Lost Tee");
    expect(message).toMatch(/L \/ White \| x2 \| .*5,000\.00/);
    expect(message).toContain("https://shop.test/shop/paradise-lost-tee");
    expect(message).toContain("2. Ruthless Tee");
    expect(message).toMatch(/Total before delivery: .*7,500\.00/);
    expect(message).toContain("Delivery address:");
  });

  it("leaves the total out when a price can't be converted", () => {
    expect(order([{ ...line, currency: "USD" }])).not.toContain("Total before delivery");
  });

  it("keeps the link short enough for a full cart in Sinhala", () => {
    const message = order(Array.from({ length: 40 }, (_, index) => ({ ...line, productId: String(index) })), translations.si as never);
    expect(message).toContain("25");
    expect(withWhatsAppMessage("https://wa.me/94770000000", message).length).toBeLessThan(6000);
  });

  it("replaces card checkout only while chat orders are on", () => {
    const chat = renderToStaticMarkup(createElement(CartView, { chatOrders: true }));
    expect(chat).toContain("Order on WhatsApp");
    expect(chat).not.toContain('href="/checkout"');
    const card = renderToStaticMarkup(createElement(CartView));
    expect(card).toContain('href="/checkout"');
    expect(card).not.toContain("Order on WhatsApp");
  });

  it("offers no order button for an empty cart at checkout", () => {
    expect(renderToStaticMarkup(createElement(ChatCheckout))).toContain("wa.me/94770000000");
    state.lines = [];
    expect(renderToStaticMarkup(createElement(ChatCheckout))).not.toContain("wa.me");
  });
});

describe("cart photos", () => {
  const saved = (image: string) => parseStoredCart(JSON.stringify([{ ...line, image }])).length;
  it("keeps items whose photo was uploaded in the Control Room", () => {
    expect(saved("https://abc.supabase.co/storage/v1/object/public/product-images/a/1.webp")).toBe(1);
  });
  it("refuses photos from anywhere else", () => {
    expect(saved("https://evil.example/track.png")).toBe(0);
    expect(saved("javascript:alert(1)")).toBe(0);
  });
});

describe("Christmas banner discount", () => {
  it("shows the largest real discount, and none when nothing is reduced", () => {
    expect(bestDiscount([{ price: 200000, compareAtPrice: 250000 }, { price: 90000, compareAtPrice: 100000 }, { price: 1 }])).toBe(20);
    expect(bestDiscount([{ price: 250000 }])).toBe(0);
  });
});
