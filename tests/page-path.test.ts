import { describe, expect, it } from "vitest";

import { canHoldAccountDialog, pagePathname } from "@/lib/page-path";

describe("the page behind the account pop-up", () => {
  it("keeps the page's own path while the address says /account", () => {
    expect(pagePathname("/account", ["(home)", "__PAGE__"])).toBe("/");
    expect(pagePathname("/account/orders", ["shop", "haunting-tee"])).toBe("/shop/haunting-tee");
    expect(pagePathname("/account/settings", ["admin", "products"])).toBe("/admin/products");
    expect(pagePathname("/account/orders", ["account", "orders"])).toBe("/account/orders");
    expect(pagePathname("/shop", ["account"])).toBe("/shop");
  });

  it("opens only over a normal page", () => {
    expect(["/", "/shop", "/admin"].every(canHoldAccountDialog)).toBe(true);
    expect(["/login", "/signup", "/account", "/account/orders"].some(canHoldAccountDialog)).toBe(false);
  });
});
