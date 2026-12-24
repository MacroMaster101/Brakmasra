// One checkout attempt, remembered in this browser tab. Sending the same cart
// again reuses the key, so a double click or a retry can never order twice.

const storageKey = "brakmasra-checkout-v1";
type Attempt = {
  key: string;
  body: string;
  /** The order number, once the payment page has opened. */
  order?: string;
};
export type AttemptedCart = { currency: string; lines: { productId: string; size: string; color: string; quantity: number }[] };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Used when the browser blocks storage.
let memory: Attempt | null = null;

function store(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function currentAttempt(from = store()): Attempt | null {
  try {
    const saved = JSON.parse(from?.getItem(storageKey) ?? "null") as Partial<Attempt> | null;
    if (typeof saved?.key === "string" && typeof saved.body === "string") {
      return { key: saved.key, body: saved.body, ...(typeof saved.order === "string" ? { order: saved.order } : {}) };
    }
  } catch {
    // Damaged or blocked storage: start again.
  }
  return memory;
}

function save(attempt: Attempt | null, to: Store | null) {
  memory = attempt;
  try {
    if (attempt) to?.setItem(storageKey, JSON.stringify(attempt));
    else to?.removeItem(storageKey);
  } catch {
    // The in-memory copy still covers this page.
  }
}

/** The key to send for `body`, and the earlier attempt it replaces when the cart changed or must start again. */
export function checkoutAttempt(body: string, restart = false, where = store()): { key: string; replaces?: string } {
  const previous = currentAttempt(where);
  if (previous?.body === body && !restart) return { key: previous.key };
  const next = { key: crypto.randomUUID(), body };
  save(next, where);
  return previous ? { key: next.key, replaces: previous.key } : { key: next.key };
}

/** What `checkoutAttempt` was given: the cart and the guest's email ("" for members). */
export function attemptBody(cart: AttemptedCart, email: string) {
  return JSON.stringify([cart, email]);
}

export function readAttempt(attempt: Attempt | null): { cart: AttemptedCart; email: string } | null {
  try {
    const [cart, email] = JSON.parse(attempt?.body ?? "null") as [AttemptedCart, string];
    return Array.isArray(cart.lines) && typeof email === "string" ? { cart, email } : null;
  } catch {
    return null;
  }
}

/** Ties the attempt to its order, so only that order's receipt can empty the cart. */
export function rememberOrder(key: string, order: string, where = store()) {
  const attempt = currentAttempt(where);
  if (attempt?.key === key) save({ ...attempt, order }, where);
}

export function forgetAttempt(where = store()) {
  save(null, where);
}
