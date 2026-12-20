import "server-only";

import { ORDER_STATUS_VALUES, type OrderStatusValue } from "@/lib/order-status";
import { getSupabaseServerClient } from "@/lib/supabase";

export const ORDER_STATUSES = ORDER_STATUS_VALUES;
export type OrderStatus = OrderStatusValue;

/** What the account orders list shows; safe to pass to client components. */
export type MemberOrder = {
  publicId: string;
  status: OrderStatus;
  currency: string;
  totalMinor: number;
  createdAt: string;
};

type OrderRow = {
  public_id: string;
  status: string;
  currency: string;
  total_minor: number;
  created_at: string;
};

function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}

/**
 * The member's most recent orders, or null when they could not be read.
 * `orders` has RLS with no public policies, so only the service role can read
 * it; callers must pass the account ID from the verified session. Orders are
 * never matched by email, because an address can pass to someone else.
 */
export async function getMemberOrders(userId: string): Promise<MemberOrder[] | null> {
  const supabase = getSupabaseServerClient();
  if (!supabase || !userId) return null;

  try {
    const { data, error } = await supabase
      .from("orders")
      .select("public_id, status, currency, total_minor, created_at")
      .eq("customer_user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error || !data) {
      console.error("Member orders could not be read", { code: error?.code });
      return null;
    }

    return (data as OrderRow[]).flatMap((row) => (isOrderStatus(row.status)
      ? [{
        publicId: row.public_id,
        status: row.status,
        currency: row.currency.trim().toUpperCase(),
        totalMinor: row.total_minor,
        createdAt: row.created_at,
      }]
      : []));
  } catch {
    console.error("Member orders could not be read");
    return null;
  }
}
