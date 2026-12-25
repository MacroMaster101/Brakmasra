"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { RoundedSelect } from "@/components/control-room/rounded-select";
import { colorLabel } from "@/lib/product-options";
import { useCurrency } from "@/components/currency-provider";
import { parseCurrency } from "@/lib/currency";
import { formatMoney } from "@/lib/cart";
import type { CheckoutQuote } from "@/lib/checkout-quote";
import { LockKeyhole } from "lucide-react";
import { useCart } from "@/components/cart-provider";
import { useLanguage } from "@/components/language-provider";
import { CheckoutLoadingState } from "@/components/loading-states";
import { attemptBody, checkoutAttempt, currentAttempt, readAttempt, rememberOrder } from "@/lib/checkout-attempt";
import { localizeServerMessage } from "@/lib/i18n";
import { cartSubtotalInCurrency, isConverted } from "@/lib/cart-currency";
import { WhatsAppOrder } from "@/components/whatsapp-order";

export function CheckoutHeader({ chatOrders = false }: { chatOrders?: boolean }) {
  const { t } = useLanguage();

  return (
    <header className="checkout-header">
      <div>
        {!chatOrders && <span className="eyebrow checkout-eyebrow"><LockKeyhole aria-hidden="true" />{t.checkoutEyebrow}</span>}
        <h1>{t.checkoutTitle}</h1>
      </div>
    </header>
  );
}

function EmptyCheckout() {
  const { t } = useLanguage();
  return (
    <section className="checkout-form panel" aria-labelledby="empty-checkout-title">
      <h2 id="empty-checkout-title">{t.cartEmptyTitle}</h2>
      <p>{t.cartEmptyDesc}</p>
      <Link className="button button-primary" href="/shop">{t.cartVisitShop}</Link>
    </section>
  );
}

/** Stands in for the payment form while card payment is not set up. */
export function ChatCheckout() {
  const { hydrated, lines } = useCart();
  const { t, lang } = useLanguage();
  const { currency, usdRate } = useCurrency();
  if (!hydrated) return <CheckoutLoadingState embedded />;
  if (!lines.length) return <EmptyCheckout />;
  const total = cartSubtotalInCurrency(lines, currency, usdRate);

  return (
    <section className="checkout-form panel" aria-labelledby="chat-checkout-title">
      <h2 id="chat-checkout-title">{t.waOrderTitle}</h2>
      <p>{t.waOrderDesc}</p>
      <ul className="chat-order-lines">
        {lines.map((line) => (
          <li key={`${line.productId}-${line.size}-${line.color}`}>
            <span><strong>{line.name}</strong>{[line.size, colorLabel(line.color, lang)].filter(Boolean).join(" / ")}</span>
            <span>×{line.quantity}</span>
          </li>
        ))}
      </ul>
      {total !== null && <div className="checkout-quote"><span>{t.checkoutQuoteTotal}</span><strong>{lines.some((line) => isConverted(line, currency)) ? "≈ " : ""}{formatMoney(total, currency)}</strong></div>}
      <p className="checkout-quote-note">{t.waOrderNote}</p>
      <WhatsAppOrder lines={lines} />
    </section>
  );
}

export function CheckoutForm({ memberEmail, cancelled = false }: { memberEmail?: string; cancelled?: boolean }) {
  const { hydrated, lines } = useCart();
  const { t, lang } = useLanguage();
  const { currency, setCurrency } = useCurrency();
  const cart = { currency, lines: lines.map(({ productId, size, color, quantity }) => ({ productId, size, color, quantity })) };
  const requestBody = JSON.stringify(cart);
  // True once the server says the earlier payment page has closed.
  const [restart, setRestart] = useState(false);
  // An unfinished payment for this cart is found by its email too, so a guest gets it filled in.
  const [savedEmail] = useState(() => (typeof window === "undefined" ? "" : readAttempt(currentAttempt())?.email ?? ""));
  const quoteKey = `${restart}:${requestBody}`;
  const [quoteState, setQuoteState] = useState<{ key: string; quote?: CheckoutQuote; error?: string }>({ key: "" });
  const quote = quoteState.key === quoteKey ? quoteState.quote : undefined;
  const quoteError = quoteState.key === quoteKey ? quoteState.error : undefined;
  const checking = hydrated && lines.length > 0 && quoteState.key !== quoteKey;
  useEffect(() => {
    if (!hydrated || !lines.length) return;
    const controller = new AbortController();
    // Names this tab's unfinished payment: what it holds is still for this buyer.
    const attempt = currentAttempt();
    const body = attempt ? JSON.stringify({ ...JSON.parse(requestBody), attempt: attempt.key, email: readAttempt(attempt)?.email ?? "", restart }) : requestBody;
    fetch("/api/checkout/quote", { method: "POST", headers: { "content-type": "application/json" }, body, signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (response.ok && data.quote?.currency === currency && Number.isSafeInteger(data.quote.subtotalMinor)) setQuoteState({ key: quoteKey, quote: data.quote });
      else setQuoteState({ key: quoteKey, error: typeof data.message === "string" ? data.message : t.checkoutFailed });
    }).catch(() => { if (!controller.signal.aborted) setQuoteState({ key: quoteKey, error: t.checkoutUnavailable }); });
    return () => controller.abort();
  }, [currency, hydrated, lines.length, quoteKey, requestBody, restart, t.checkoutFailed, t.checkoutUnavailable]);
  const [status, setStatus] = useState(cancelled ? t.checkoutReturned : "");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lines.length || submitting) return;

    // Members' orders always use their account email; the server ignores any other.
    const email = memberEmail ? "" : String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setSubmitting(true);
    setStatus(t.checkoutCreating);

    try {
      const attempt = checkoutAttempt(attemptBody(cart, email), restart);
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...cart, email, ...attempt }),
      });
      const data = await response.json().catch(() => null) as { url?: unknown; order?: unknown; message?: unknown; restart?: unknown } | null;
      if (response.ok && typeof data?.url === "string" && data.url.startsWith("https://")) {
        if (typeof data.order === "string") rememberOrder(attempt.key, data.order);
        // Keep the button disabled: the browser is leaving for the payment page.
        window.location.assign(data.url);
        return;
      }
      setRestart(data?.restart === true);
      setStatus(localizeServerMessage(typeof data?.message === "string" ? data.message : t.checkoutFailed, lang));
    } catch {
      // The request may have arrived. The same key is sent again, so nothing is ordered twice.
      setStatus(t.checkoutUnavailable);
    }
    setSubmitting(false);
  }

  if (!hydrated) return <CheckoutLoadingState embedded />;
  if (!lines.length) return <EmptyCheckout />;

  return (
    <form className="checkout-form panel" onSubmit={submit}>
      <h2>{t.checkoutFormTitle}</h2>
      <p>{t.checkoutFormDesc}</p>
      <label className="checkout-currency"><span>{t.checkoutCurrency}</span><RoundedSelect value={currency} onValueChange={value => { setCurrency(parseCurrency(value)); setStatus(""); }}><option value="LKR">LKR — {t.storeLkrName}</option><option value="USD">USD — {t.storeUsdName}</option></RoundedSelect></label>
      {memberEmail
        ? <p>{t.checkoutOrderFor} <strong className="cr-break">{memberEmail}</strong></p>
        : <label className="checkout-currency"><span>{t.accountEmail}</span><input type="email" name="email" required maxLength={254} autoComplete="email" defaultValue={savedEmail} /></label>}
      {checking && <p role="status">{t.checkoutQuoteLoading}</p>}
      {quoteError && <p role="alert" className="form-status">{localizeServerMessage(quoteError, lang)}</p>}
      {quote && <div className="checkout-quote"><span>{t.checkoutQuoteTotal}</span><strong>{formatMoney(quote.subtotalMinor, quote.currency)}</strong></div>}
      <p className="checkout-quote-note">{t.checkoutQuoteNote}</p>
      <button className="button button-primary full" disabled={!lines.length || !quote || submitting} type="submit">
        {submitting ? t.checkoutStarting : t.checkoutContinue}
      </button>
      <p className="form-status" aria-live="polite">{status}</p>
    </form>
  );
}
