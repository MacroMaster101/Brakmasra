"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ArrowRight, PackageOpen, RefreshCw } from "lucide-react";

import { useLanguage } from "@/components/language-provider";
import { formatMoney } from "@/lib/cart";
import { formatDate, type TextKey } from "@/lib/i18n";
import type { MemberOrder, OrderStatus } from "@/lib/orders";

const statusLabels: Record<OrderStatus, TextKey> = {
  pending: "accountOrderStatusPending",
  paid: "accountOrderStatusPaid",
  fulfilled: "accountOrderStatusFulfilled",
  cancelled: "accountOrderStatusCancelled",
  refunded: "accountOrderStatusRefunded",
};

/** `orders` is null when they could not be read, which must not look like having none. */
export function OrdersList({ orders }: { orders: MemberOrder[] | null }) {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const [retrying, startRetry] = useTransition();

  if (orders === null) {
    return (
      <section className="account-section account-empty" role="alert">
        <PackageOpen aria-hidden="true" />
        <h2>{t.accountOrdersUnavailable}</h2>
        <p>{t.accountOrdersUnavailableDesc}</p>
        <button className="button button-primary" type="button" disabled={retrying} onClick={() => startRetry(() => router.refresh())}>
          {t.errorRetry} <RefreshCw aria-hidden="true" />
        </button>
      </section>
    );
  }

  if (orders.length === 0) {
    return (
      <section className="account-section account-empty">
        <PackageOpen aria-hidden="true" />
        <h2>{t.accountNoOrders}</h2>
        <p>{t.accountNoOrdersDesc}</p>
        <Link className="button button-primary" href="/shop">{t.homeExploreBtn} <ArrowRight aria-hidden="true" /></Link>
      </section>
    );
  }

  return (
    <section className="account-section" aria-label={t.accountOrdersTitle}>
      <ol className="account-order-list">
        {orders.map((order) => (
          <li key={order.publicId} className="account-order">
            <div>
              <strong><span className="sr-only">{t.accountOrderNumber} </span>{order.publicId}</strong>
              <time dateTime={order.createdAt}>{formatDate(order.createdAt, lang)}</time>
            </div>
            <em className={`account-order-status is-${order.status}`}>{t[statusLabels[order.status]]}</em>
            <strong className="account-order-total"><span className="sr-only">{t.accountOrderTotal} </span>{formatMoney(order.totalMinor, order.currency)}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}
