import type { Metadata } from "next";

import { loadSection, noIndex, requireControlRoom } from "@/app/admin/access";
import { ControlRoomAccounts, type AccountsData } from "@/components/control-room/accounts";
import { listAccounts } from "@/lib/control-room";
import { canDeleteAccount } from "@/lib/control-room-validation";

export const metadata: Metadata = { title: "Accounts", robots: noIndex };
export const dynamic = "force-dynamic";

export default async function ControlRoomAccountsPage() {
  const viewer = await requireControlRoom("manage_accounts", "/admin/accounts");
  const accounts = await loadSection<AccountsData>(async () => {
    const result = await listAccounts();
    return result && {
      ...result,
      // Only shapes each row; the action checks again.
      accounts: result.accounts.map((account) => ({ ...account, canDelete: canDeleteAccount(viewer, account) })),
    };
  });

  return <ControlRoomAccounts viewerId={viewer.id} data={accounts} />;
}
