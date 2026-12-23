import { AccountDialog } from "@/components/account/account-dialog";
import { StoreComingSoon } from "@/components/coming-soon";
import { authEnabled } from "@/lib/features";

/**
 * Links to /account inside the site open here, over the current page.
 * A refresh or a shared link still shows the full page in app/account.
 */
export default function AccountDialogLayout({ children }: { children: React.ReactNode }) {
  return <AccountDialog>{authEnabled ? children : <StoreComingSoon area="account" />}</AccountDialog>;
}
