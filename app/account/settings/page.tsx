import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getAccountMember } from "@/app/account/current-member";
import { DeleteAccount } from "@/components/account/delete-account";
import { EmailSettings } from "@/components/account/email-settings";
import { PasswordSettings } from "@/components/account/password-settings";
import { GoogleSignIn } from "@/components/account/sign-in-methods";
import { authEnabled } from "@/lib/features";
import { isStaff } from "@/lib/roles";

export const metadata: Metadata = { title: "Account settings" };

export default async function SettingsPage() {
  // The layout shows the closed state; pages may render alongside it, so bail out here too.
  if (!authEnabled) return null;
  const member = await getAccountMember();
  if (!member) redirect("/login?next=/account/settings");

  return (
    <div className="account-section account-settings">
      <EmailSettings email={member.email} />
      <PasswordSettings email={member.email} hasPassword={member.hasPassword} />
      <GoogleSignIn connected={member.providers.includes("google")} />
      <DeleteAccount email={member.email} hasPassword={member.hasPassword} hasRole={isStaff(member.role)} />
    </div>
  );
}
