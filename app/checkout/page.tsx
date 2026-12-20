import type { Metadata } from "next";
import { StoreComingSoon } from "@/components/coming-soon";
import { ChatCheckout, CheckoutForm, CheckoutHeader } from "@/components/checkout-form";
import { commerceEnabled } from "@/lib/features";
import { getCurrentMember } from "@/lib/member";
import { chatOrders } from "@/lib/chat-orders";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!commerceEnabled) return <StoreComingSoon area="checkout" />;
  const [member, params] = await Promise.all([getCurrentMember(), searchParams]);
  const byChat = chatOrders();
  return (
    <div className="checkout-page">
      <div className="checkout-shell">
        <CheckoutHeader chatOrders={byChat} />
        {byChat ? <ChatCheckout /> : <CheckoutForm memberEmail={member?.email} cancelled={params.cancelled === "1"} />}
      </div>
    </div>
  );
}
