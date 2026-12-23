"use client";

import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { usePathname } from "next/navigation";

import { useLanguage } from "@/components/language-provider";
import { accountTitleKey } from "@/lib/page-path";

type AccountHeaderProps = {
  demo: boolean;
  logoutAction: () => Promise<void>;
  /** Extra buttons or links shown before Sign out. */
  actions?: ReactNode;
};

export function AccountHeader({ demo, logoutAction, actions }: AccountHeaderProps) {
  const { t } = useLanguage();
  const pathname = usePathname();

  return (
    <header className="account-hero">
      <h1>{t[accountTitleKey(pathname)]}</h1>
      <div className="account-hero-actions">
        {actions}
        <form action={logoutAction}>
          <button className="button button-secondary" type="submit">
            <LogOut aria-hidden="true" />
            {demo ? t.accountExitPreview : t.accountSignOut}
          </button>
        </form>
      </div>
    </header>
  );
}
