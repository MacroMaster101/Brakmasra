// Client-safe order status list, shared by the server loaders and the Control Room forms.
export const ORDER_STATUS_VALUES = ["pending", "paid", "fulfilled", "cancelled", "refunded"] as const;
export type OrderStatusValue = (typeof ORDER_STATUS_VALUES)[number];

/**
 * The statuses staff may set next, starting with the current one. When an order
 * was paid online, only the payment provider can say it was paid, cancelled, or
 * refunded. An order with an open payment or stock issue can't be sent yet. The
 * database enforces the same steps in admin_update_order().
 */
export function nextOrderStatuses(current: OrderStatusValue, paidOnline: boolean, hasIssue = false): OrderStatusValue[] {
  const steps: Record<OrderStatusValue, OrderStatusValue[]> = {
    pending: paidOnline ? [] : ["paid", "cancelled"],
    paid: paidOnline ? ["fulfilled"] : ["fulfilled", "refunded"],
    fulfilled: paidOnline ? ["paid"] : ["paid", "refunded"],
    cancelled: [],
    refunded: [],
  };
  return [current, ...steps[current].filter((next) => !(hasIssue && next === "fulfilled"))];
}
