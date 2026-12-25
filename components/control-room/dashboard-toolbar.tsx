"use client";
import Link from "next/link";
import { Bell, Menu } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { MemberMenu } from "@/components/member-menu";
import { useLanguage } from "@/components/language-provider";
import { usePagePath } from "@/components/content-provider";
import { useDashboardShell } from "@/components/control-room/dashboard-shell";
import { DashboardSearch } from "@/components/control-room/dashboard-search";
import type { MemberSummary } from "@/lib/member";
import { can } from "@/lib/roles";

export function DashboardToolbar({ member, unread }: { member: MemberSummary; unread?: number | null }) {
  const { t } = useLanguage();
  const pathname = usePagePath();
  const { menuButton, mobileOpen, openMobile } = useDashboardShell();
  return (
    <header className="dashboard-topbar">
      <button ref={menuButton} className="dashboard-icon dashboard-mobile-toggle" type="button" onClick={openMobile} aria-label={t.crNavMenu} aria-haspopup="dialog" aria-expanded={mobileOpen}><Menu aria-hidden="true" /></button>
      <Link href="/" className="dashboard-mobile-brand" aria-label={`BRAKMASRA ${t.navHome}`}>BRAKMASRA</Link>
      <DashboardSearch role={member.role} />
      <div className="dashboard-tools">
        <span className="dashboard-language"><LanguageSwitcher variant="dashboard" /></span>
        <ThemeToggle />
        {can(member.role, "view_messages") && (
          <Link className="dashboard-icon dashboard-inbox" href="/admin/messages?status=new" aria-label={unread == null ? t.crTabMessages : t.crUnreadMessages(unread)} title={t.crTabMessages}>
            <Bell aria-hidden="true" />
            {unread != null && unread > 0 && <span>{unread > 99 ? "99+" : unread}</span>}
          </Link>
        )}
        <MemberMenu key={pathname} member={member} variant="dashboard" />
      </div>
    </header>
  );
}
