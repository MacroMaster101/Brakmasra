"use client";

import Link from "next/link";
import { usePagePath } from "@/components/content-provider";
import { useEffect, useRef } from "react";
import {
  CalendarDays,
  ChevronDown,
  Store,
  ArrowUpRight,
  FilePenLine,
  Inbox,
  LayoutDashboard,
  Layers,
  Mail,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ServerCog,
  Shirt,
  Star,
  TicketPercent,
  UserRoundCog,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import { useDashboardShell } from "@/components/control-room/dashboard-shell";
import { dashboardCreateLabels } from "@/lib/dashboard-navigation";
import { can } from "@/lib/roles";
import { useLanguage } from "@/components/language-provider";
import { CONTROL_ROOM_SECTIONS, type ControlRoomSection } from "@/lib/control-room-validation";
import type { TextKey } from "@/lib/i18n";
import type { MemberRole } from "@/lib/roles";
import { lockPageScroll } from "@/lib/page-scroll-lock";

const tabs: Record<ControlRoomSection, { label: TextKey; icon: LucideIcon }> = {
  overview: { label: "crTabOverview", icon: LayoutDashboard },
  products: { label: "crTabProducts", icon: Shirt },
  collections: { label: "crTabCollections", icon: Layers },
  discounts: { label: "crTabDiscounts", icon: TicketPercent },
  orders: { label: "crTabOrders", icon: Package },
  reviews: { label: "crTabReviews", icon: Star },
  messages: { label: "crTabMessages", icon: Inbox },
  subscribers: { label: "crTabSubscribers", icon: Mail },
  team: { label: "crTabTeam", icon: Users },
  accounts: { label: "crTabAccounts", icon: UserRoundCog },
  events: { label: "crTabEvents", icon: CalendarDays },
  content: { label: "crTabContent", icon: FilePenLine },
  site: { label: "crTabSite", icon: ServerCog },
};

/** Sidebar groups, in order; a group only shows when the viewer can open one of its sections. */
const groups: { label: TextKey | null; sections: ControlRoomSection[] }[] = [
  { label: null, sections: ["overview"] },
  { label: "crNavShop", sections: ["products", "collections", "discounts", "orders", "reviews"] },
  { label: "crNavPeople", sections: ["messages", "subscribers", "team", "accounts"] },
  { label: "crNavSystem", sections: ["events", "content", "site"] },
];

type ControlRoomHeaderProps = {
  role: MemberRole;
  /** Worked out on the server from the viewer's role; only these sections render. */
  sections: ControlRoomSection[];
  /** Reviews waiting for approval; null or undefined shows no number. */
  waitingReviews?: number | null;
  /** New contact messages; null or undefined shows no number. */
  unread?: number | null;
};

function isCurrent(href: string, pathname: string) {
  return href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function SectionLinks({ sections, pathname, role, waitingReviews, unread, compact = false, onNavigate }: ControlRoomHeaderProps & {
  pathname: string;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useLanguage();
  const allowed = new Set(sections);
  const counts: Partial<Record<ControlRoomSection, { value: number; label: string }>> = {
    ...(waitingReviews ? { reviews: { value: waitingReviews, label: t.crReviewsWaitingCount(waitingReviews) } } : {}),
    ...(unread ? { messages: { value: unread, label: t.crUnreadMessages(unread) } } : {}),
  };

  return groups.map((group) => {
    const items = CONTROL_ROOM_SECTIONS.filter((section) => group.sections.includes(section.key) && allowed.has(section.key));
    if (items.length === 0) return null;
    return (
      <div className="cr-nav-group" key={group.label ?? "main"}>
        {group.label && <p className="cr-nav-heading">{t[group.label]}</p>}
        <ul>
          {items.map(({ key, href }) => {
            const { label, icon: Icon } = tabs[key];
            const create = can(role, "manage_catalog") ? dashboardCreateLabels[key] : undefined;
            const active = isCurrent(href, pathname);
            const count = counts[key];
            if (create && !compact) {
              const creating = pathname === `${href}/new`;
              return (
                <li key={key}>
                  <details className="dashboard-nav-section" open={active}>
                    <summary data-active={active || undefined}><Icon aria-hidden="true" /><span>{t[label]}</span><ChevronDown className="dashboard-nav-chevron" aria-hidden="true" /></summary>
                    <ul className="dashboard-subnav">
                      <li><Link href={href} aria-current={active && !creating ? "page" : undefined} onClick={onNavigate}>{t.crViewAll}</Link></li>
                      <li><Link href={`${href}/new`} aria-current={creating ? "page" : undefined} onClick={onNavigate}>{t[create]}</Link></li>
                    </ul>
                  </details>
                </li>
              );
            }
            return (
              <li key={key}>
                <Link href={href} data-tip={compact ? t[label] : undefined} aria-label={compact ? [t[label], count?.label].filter(Boolean).join(", ") : undefined} aria-current={active ? "page" : undefined} onClick={onNavigate}>
                  <Icon aria-hidden="true" />
                  <span>{t[label]}</span>
                  {count && <span className="cr-nav-count" aria-label={count.label}>{count.value > 99 ? "99+" : count.value}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    );
  });
}

function SidebarBrand({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { t } = useLanguage();
  return <Link className="dashboard-sidebar-brand" href="/" onClick={onNavigate} aria-label={`BRAKMASRA ${t.navHome}`}>{compact ? "B." : <span>BRAKMASRA<small>{t.crTitle}</small></span>}</Link>;
}

function StoreLink() {
  const { t } = useLanguage();
  return (
    <Link className="dashboard-store-card" href="/" target="_blank" rel="noopener" title={t.crViewStore} aria-label={t.crViewStore}>
      <Store aria-hidden="true" /><span>{t.crViewStore}</span><ArrowUpRight aria-hidden="true" />
    </Link>
  );
}

export function ControlRoomHeader(props: ControlRoomHeaderProps) {
  const { t } = useLanguage();
  const pathname = usePagePath();
  const { compact, toggle, mobileOpen, closeMobile, menuButton } = useDashboardShell();
  const collapseLabel = compact ? t.crExpandSidebar : t.crCollapseSidebar;
  const Collapse = compact ? PanelLeftOpen : PanelLeftClose;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeMenu = () => dialogRef.current?.close();

  useEffect(() => { dialogRef.current?.close(); }, [pathname]);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) dialogRef.current?.close(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);
  useEffect(() => {
    if (!mobileOpen) { dialogRef.current?.close(); return; }
    dialogRef.current?.showModal();
    closeRef.current?.focus();
    return lockPageScroll();
  }, [mobileOpen]);

  return <>
    <aside id="dashboard-sidebar" className="cr-sidebar" aria-label={t.crTabsLabel}>
      <div className="dashboard-sidebar-top">
        <SidebarBrand compact={compact} />
        <button className="dashboard-icon dashboard-collapse" type="button" onClick={toggle} aria-label={collapseLabel} aria-expanded={!compact} aria-controls="dashboard-sidebar"><Collapse aria-hidden="true" /></button>
      </div>
      <nav className="cr-nav" aria-label={t.crTabsLabel}><SectionLinks {...props} pathname={pathname} compact={compact} /></nav>
      <StoreLink />
    </aside>
    <dialog
      ref={dialogRef}
      className="cr-sheet"
      aria-label={t.crTabsLabel}
      onClose={() => { closeMobile(); menuButton.current?.focus(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeMenu();
      }}
    >
      <div className="cr-sheet-inner">
        <div className="dashboard-sidebar-top"><SidebarBrand onNavigate={closeMenu} /><button ref={closeRef} className="dashboard-icon" type="button" onClick={closeMenu} aria-label={t.crNavClose}><X aria-hidden="true" /></button></div>
        <nav className="cr-nav" aria-label={t.crTabsLabel}><SectionLinks {...props} pathname={pathname} onNavigate={closeMenu} /></nav>
        <StoreLink />
      </div>
    </dialog>
  </>;
}
