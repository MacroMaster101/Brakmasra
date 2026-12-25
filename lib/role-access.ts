import type { TextKey } from "@/lib/i18n";
import { can, type MemberRole } from "@/lib/roles";

/** What a role can do in the Control Room, in plain words. Built from the same rules the server checks. */
export function roleAccess(role: MemberRole): TextKey[] {
  const items: TextKey[] = [];
  if (can(role, "manage_catalog")) items.push("crAccessCatalog");
  else if (can(role, "view_catalog")) items.push("crAccessCatalogView");
  if (can(role, "manage_orders")) items.push("crAccessOrdersManage");
  else if (can(role, "view_orders")) items.push("crAccessOrders");
  if (can(role, "moderate_reviews")) items.push("crAccessReviews");
  if (can(role, "view_messages")) items.push("crAccessMessages");
  if (can(role, "view_newsletter")) items.push("crAccessNewsletter");
  if (can(role, "manage_content")) items.push("crAccessContent");
  if (can(role, "manage_team")) items.push(role === "web_dev" ? "crAccessTeamWebDev" : "crAccessTeamOwner");
  if (can(role, "manage_accounts")) items.push("crAccessAccounts");
  if (can(role, "manage_site")) items.push("crAccessSite");
  return items.length > 0 ? items : ["crAccessSupporter"];
}
