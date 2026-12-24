"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";

import { useCart } from "@/components/cart-provider";
import { useLanguage } from "@/components/language-provider";
import { currentAttempt, forgetAttempt, readAttempt } from "@/lib/checkout-attempt";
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
  const { hydrated, removePurchased } = useCart();
  const router = useRouter();
  const [checking, startCheck] = useTransition();
  const { state } = result;
  const paidOrder = state === "paid" ? result.publicId : null;

  useEffect(() => {
    // Only the tab that paid for this very order takes its items out of the cart,
    // and only once: an older receipt must not touch a newer cart or payment.
    if (!paidOrder || !hydrated) return;
    const attempt = currentAttempt();
    if (attempt?.order !== paidOrder) return;
    const bought = readAttempt(attempt);
    if (bought) removePurchased(bought.cart.lines);
    forgetAttempt();
  }, [paidOrder, hydrated, removePurchased]);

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
