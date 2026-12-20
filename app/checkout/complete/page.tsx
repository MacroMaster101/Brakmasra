import type { Metadata } from "next";

import { CheckoutComplete } from "@/components/checkout-complete";
import { stripeConnection } from "@/lib/payment-settings";
import { checkoutResult, type CheckoutResult } from "@/lib/payments";
import { getSupabaseServerClient } from "@/lib/supabase";

export const metadata: Metadata = { title: "Order status", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Where Stripe sends buyers back to. Shows only an order number and its state, never personal details. */
export default async function CheckoutCompletePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { session_id: sessionId } = await searchParams;
  const db = getSupabaseServerClient();
  let result: CheckoutResult = { state: "unknown" };
  if (typeof sessionId === "string" && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(sessionId)) {
    result = db ? await checkoutResult(db, stripeConnection()?.stripe ?? null, sessionId) : { state: "unavailable" };
  }
  return <div className="checkout-page"><div className="checkout-shell"><CheckoutComplete result={result} /></div></div>;
}
