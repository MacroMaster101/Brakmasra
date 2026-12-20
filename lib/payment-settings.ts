import "server-only";

import Stripe from "stripe";
import type { Stripe as StripeTypes } from "stripe";

import { parseMoney } from "@/lib/store-admin-validation";
import type { CheckoutInput } from "@/lib/checkout-quote";

// Payments stay closed until the keys AND the owner's delivery prices are set.
// Nothing here has a default price or country: a guess would charge real people.

export type PaymentSettings = {
  stripe: StripeTypes;
  webhookSecret: string;
  shippingCountries: string[];
  /** Delivery fee in minor units, or null when that currency has none set. */
  shippingMinor: (currency: CheckoutInput["currency"]) => number | null;
};

/** "350" or "0" in the .env file becomes minor units; anything else is not set. */
export function parseShippingFee(value: string | undefined): number | null {
  const amount = value?.trim() ?? "";
  if (/^0+(\.0{1,2})?$/.test(amount)) return 0;
  return amount ? parseMoney(amount) : null;
}

export function parseShippingCountries(value: string | undefined): string[] {
  const codes = (value ?? "").split(",").map((code) => code.trim().toUpperCase()).filter(Boolean);
  return codes.every((code) => /^[A-Z]{2}$/.test(code)) ? [...new Set(codes)] : [];
}

let client: { key: string; stripe: StripeTypes } | undefined;

/** Stripe and its webhook secret, or null when either is missing. */
export function stripeConnection(environment = process.env) {
  const key = environment.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = environment.STRIPE_WEBHOOK_SECRET?.trim();
  if (!key || !/^(sk|rk)_(test|live)_/.test(key) || !webhookSecret?.startsWith("whsec_")) return null;
  if (client?.key !== key) client = { key, stripe: new Stripe(key, { maxNetworkRetries: 1, timeout: 15_000, telemetry: false }) };
  return { stripe: client.stripe, webhookSecret };
}

/** Everything a new payment needs, or null while any part is missing. */
export function paymentSettings(environment = process.env): PaymentSettings | null {
  const connection = stripeConnection(environment);
  const shippingCountries = parseShippingCountries(environment.STORE_SHIPPING_COUNTRIES);
  const fees = { LKR: parseShippingFee(environment.STORE_SHIPPING_FEE_LKR), USD: parseShippingFee(environment.STORE_SHIPPING_FEE_USD) };
  if (!connection || !shippingCountries.length || (fees.LKR === null && fees.USD === null)) return null;
  return { ...connection, shippingCountries, shippingMinor: (currency) => fees[currency] };
}
