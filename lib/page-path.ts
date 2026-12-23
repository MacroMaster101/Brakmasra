export const FOCUSED_AUTH_PATHS: ReadonlySet<string> = new Set(["/forgot-password", "/login", "/reset-password", "/signup"]);

export function isAccountPath(pathname: string) {
  return pathname === "/account" || pathname.startsWith("/account/");
}

export function accountTitleKey(pathname: string) {
  if (pathname === "/account/orders") return "navMyOrders";
  return pathname === "/account/settings" ? "navSettings" : "navMyProfile";
}

/**
 * The page on screen. The account pop-up changes the address to /account while the page
 * behind it stays, so the page then comes from its own route segments.
 */
export function pagePathname(pathname: string, segments: string[]) {
  if (!isAccountPath(pathname)) return pathname;
  return `/${segments.filter((segment) => !segment.startsWith("(") && !segment.startsWith("__")).join("/")}`;
}

/** The pop-up needs a normal page behind it; sign-in screens and the full account page are not. */
export function canHoldAccountDialog(pagePath: string) {
  return !isAccountPath(pagePath) && !FOCUSED_AUTH_PATHS.has(pagePath);
}
