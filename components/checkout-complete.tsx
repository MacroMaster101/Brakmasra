"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";

import { useCart } from "@/components/cart-provider";
import { useLanguage } from "@/components/language-provider";
import { currentAttempt, forgetAttempt } from "@/lib/checkout-attempt";
import type { TextKey } from "@/lib/i18n";
import type { CheckoutResult } from "@/lib/payments";

const copy: Record<CheckoutResult["state"], { title: TextKey; desc: TextKey }> = {
  paid: { title: "checkoutPaidTitle", desc: "checkoutPaidDesc" },
  waiting: { title: "checkoutWaitingTitle", desc: "checkoutWaitingDesc" },
  cancelled: { title: "checkoutCancelledTitle", desc: "checkoutCancelledDesc" },
  refunded: { title: "checkoutRefundedTitle", desc: "checkoutRefundedDesc" },
  unknown: { title: "checkoutUnknownTitle", desc: "checkoutUnknownDesc" },
  unavailable: { title: "checkoutWaitingTitle", desc: "checkoutResultUnavailableDesc" },
};

export function CheckoutComplete({ result }: { result: CheckoutResult }) {
  const { t } = useLanguage();
  const { hydrated, clear } = useCart();
  const router = useRouter();
  const [checking, startCheck] = useTransition();
  const { state } = result;

  useEffect(() => {
    // Only the tab that paid empties its cart, and only once: opening this
    // page again later must not empty a new cart.
    if (state !== "paid" || !hydrated || !currentAttempt()) return;
    clear();
    forgetAttempt();
  }, [state, hydrated, clear]);

  return (
    <section className="checkout-form panel" aria-labelledby="checkout-result-title">
      <h1 id="checkout-result-title">{t[copy[state].title]}</h1>
      <p>{t[copy[state].desc]}</p>
      {"publicId" in result && <p className="checkout-quote"><span>{t.accountOrderNumber}</span><strong>{result.publicId}</strong></p>}
      {(state === "waiting" || state === "unavailable") && (
        <button className="button button-primary full" type="button" disabled={checking} onClick={() => startCheck(() => router.refresh())}>
          <RotateCcw aria-hidden="true" />
          {t.checkoutCheckAgain}
        </button>
      )}
      {state === "cancelled"
        ? <Link className="button button-primary full" href="/cart">{t.checkoutBackToCart}</Link>
        : <Link className="button button-secondary full" href="/shop">{t.homeExploreBtn} <ArrowRight aria-hidden="true" /></Link>}
    </section>
  );
}
