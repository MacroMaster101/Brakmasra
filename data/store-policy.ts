/**
 * The store's own rules, set by the owner. The terms, the home page, the product
 * pages and the data for search engines all read them, so they can never disagree.
 */
export const RETURN_DAYS = 7;

/** Usual delivery time in Sri Lanka, counted from confirming the order. */
export const DELIVERY_DAYS = { min: 2, max: 4 };
