"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowRight, Check, CircleAlert, Info, ScrollText, Package, Wallet, Users, Mail, Shirt, UserRound, ChevronDown, type LucideIcon } from "lucide-react";

import { AuditAction, AuditChange, hasAuditDetail } from "@/components/control-room/audit";
import { BarChart, DonutChart, type BreakdownItem, type ChartTone } from "@/components/control-room/charts";
import { TopProducts, RecentOrders } from "@/components/control-room/overview-commerce";
import { rankProducts, type ProductSale } from "@/lib/dashboard-sales";
import { orderStatusLabels } from "@/components/control-room/orders";
import { EmptyState, SectionGate, SectionPanel } from "@/components/control-room/shared";
import { AccessList } from "@/components/control-room/access-list";
import { RoleBadge } from "@/components/role-badge";
import { useLanguage } from "@/components/language-provider";
import { formatMoney } from "@/lib/cart";
import type { AdminOrder, AuditEntry, OrderActivity } from "@/lib/control-room";
import type { SectionData } from "@/lib/control-room-validation";
import { seriesTotal, type DayPoint } from "@/lib/dashboard-series";
import { formatDate, type TextKey } from "@/lib/i18n";
import { ORDER_STATUS_VALUES, type OrderStatusValue } from "@/lib/order-status";
import type { MemberRole } from "@/lib/roles";
import type { CatalogHealth } from "@/lib/store-admin";

/** Only the numbers the viewer's role may see are present. */
export type OverviewStats = {
  totalProducts?: number | null;
  newMessages?: number | null;
  totalOrders?: number | null;
  paidOrders?: number | null;
  activeSubscribers?: number | null;
  roleHolders?: number | null;
};

/** Each field is present only when the role may see it; null means it failed to load. */
export type OverviewData = {
  stats: OverviewStats;
  orders?: OrderActivity | null;
  subscribers?: DayPoint[] | null;
  messages?: DayPoint[] | null;
  catalog?: CatalogHealth | null;
  drafts?: number | null;
  setup?: { ready: number; total: number; missing: TextKey[] };
  activity?: AuditEntry[] | null;
  recentOrders?: AdminOrder[] | null;
  sales?: ProductSale[] | null;
};

const statusTones: Record<OrderStatusValue, ChartTone> = {
  pending: "warning",
  paid: "success",
  fulfilled: "info",
  cancelled: "muted",
  refunded: "accent",
};

// Same digits and grouping on the server and in every browser, so hydration always matches.
function formatCount(value: number) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function formatCompact(value: number) {
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(1))}M`;
  if (value >= 1_000) return `${Number((value / 1_000).toFixed(1))}K`;
  return Number.isInteger(value) ? formatCount(value) : String(Number(value.toFixed(1)));
}

type Kpi = { key: string; label: string; value: string | null; hint?: string; href: string; icon: LucideIcon };

function KpiCards({ items }: { items: Kpi[] }) {
  const { t } = useLanguage();
  return (
    <ul className="cr-kpis">
      {items.map(({ key, label, value, hint, href, icon: Icon }) => (
        <li key={key}>
          <Link href={href} className="cr-kpi">
            <span className="cr-kpi-label"><Icon aria-hidden="true" />{label}</span>
            <strong className={value === null ? "is-unavailable" : undefined}>{value ?? t.crUnavailable}</strong>
            {hint && <small>{hint}</small>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Unavailable() {
  return <EmptyState icon={CircleAlert} title="crLoadErrorTitle" desc="crLoadErrorDesc" />;
}

type HealthItem = { key: string; label: string; count: number | null; href: string; names?: string[]; tone: "check" | "info" };

function SiteHealth({ items }: { items: HealthItem[] }) {
  const { t } = useLanguage();
  const scored = items.filter((item) => item.tone === "check" && item.count !== null);
  const passing = scored.filter((item) => item.count === 0).length;

  return (
    <SectionPanel
      id="cr-health-title"
      title="crHealthTitle"
      desc="crHealthDesc"
      actions={scored.length > 0 && <span className={`cr-health-score${passing === scored.length ? " is-clear" : ""}`}>{t.crHealthScore(passing, scored.length)}</span>}
    >
      <ul className="cr-health">
        {items.map((item) => {
          const state = item.count === null ? "unknown" : item.tone === "info" ? "info" : item.count === 0 ? "ok" : "warn";
          const Icon: LucideIcon = state === "ok" ? Check : state === "info" ? Info : CircleAlert;
          const extra = (item.names?.length ?? 0) - 3;
          return (
            <li key={item.key} data-state={state}>
              <Link href={item.href}>
                <Icon aria-hidden="true" />
                <span className="cr-health-copy">
                  <span>{item.label}</span>
                  {state === "warn" && item.names && item.names.length > 0 && (
                    <small>{item.names.slice(0, 3).join(", ")}{extra > 0 ? ` ${t.crHealthMore(extra)}` : ""}</small>
                  )}
                </span>
                <strong>{item.count === null ? t.crUnavailable : state === "ok" ? t.crHealthAllGood : formatCount(item.count)}</strong>
                <ArrowRight aria-hidden="true" className="cr-health-go" />
              </Link>
            </li>
          );
        })}
      </ul>
    </SectionPanel>
  );
}

function RecentActivity({ entries }: { entries: AuditEntry[] | null }) {
  const { t, lang } = useLanguage();
  return (
    <SectionPanel
      id="cr-activity-title"
      title="crActivityTitle"
            actions={<Link className="cr-link" href="/admin/site#cr-audit-title">{t.crActivityAll}</Link>}
    >
      {entries === null ? <Unavailable /> : entries.length === 0
        ? <EmptyState icon={ScrollText} title="crAuditEmpty" desc="crAuditEmptyDesc" />
        : (
          <ol className="cr-activity">
            {entries.map((entry) => (
              <li key={entry.id}>
                <span className="cr-activity-dot" aria-hidden="true" />
                <div>
                  <strong><AuditAction action={entry.action} unconfirmed={entry.unconfirmed} /></strong>
                  {hasAuditDetail(entry) && <span className="cr-activity-change"><AuditChange entry={entry} /></span>}
                  <small>
                    <span className="cr-break">{entry.actorEmail ?? "–"}</span>
                    {" · "}
                    <time dateTime={entry.createdAt}>{formatDate(entry.createdAt, lang)}</time>
                  </small>
                </div>
              </li>
            ))}
          </ol>
        )}
    </SectionPanel>
  );
}

function Hero({ name, children }: { name: string; children?: ReactNode }) {
  const { t } = useLanguage();
  return (
    <header className="cr-page-head">
      <div><h1 id="cr-overview-title">{t.crWelcome(name.split(" ")[0] || name)}</h1></div>
      {children}
    </header>
  );
}

/** What this person's role lets them do, for anyone who wonders why a page or button is missing. */
function YourAccess({ role }: { role: MemberRole }) {
  const { t } = useLanguage();
  return (
    <details className="cr-panel cr-disclosure">
      <summary>{t.crAccessTitle}<RoleBadge role={role} /><ChevronDown aria-hidden="true" /></summary>
      <AccessList role={role} />
    </details>
  );
}

function Dashboard({ name, role, data }: { name: string; role: MemberRole; data: OverviewData }) {
  const { t } = useLanguage();
  const { stats, orders, subscribers, messages, catalog } = data;
  const [days, setDays] = useState<7 | 14 | 30>(30);
  const period = (points: DayPoint[]) => points.slice(-days);
  const money = (minor: number) => formatMoney(minor, orders?.currency ?? "LKR");

  const kpis: Kpi[] = [];
  if ("totalOrders" in stats) {
    kpis.push({
      key: "orders",
      icon: Package,
      label: t.crStatTotalOrders,
      value: stats.totalOrders == null ? null : formatCount(stats.totalOrders),
      hint: orders ? t.crPeriodActivity(seriesTotal(period(orders.orders)), days) : undefined,
      href: "/admin/orders",
    });
    kpis.push({
      key: "revenue",
      icon: Wallet,
      label: t.crKpiRevenue,
      value: orders ? money(seriesTotal(period(orders.revenueMinor))) : null,
      hint: t.crPeriodPaid(days),
      href: "/admin/orders",
    });
  }
  if ("activeSubscribers" in stats) {
    kpis.push({
      key: "subscribers",
      icon: Users,
      label: t.crStatActiveSubscribers,
      value: stats.activeSubscribers == null ? null : formatCount(stats.activeSubscribers),
      hint: subscribers ? t.crPeriodActivity(seriesTotal(period(subscribers)), days) : undefined,
      href: "/admin/subscribers",
    });
  }
  if ("newMessages" in stats) {
    kpis.push({
      key: "messages",
      icon: Mail,
      label: t.crStatNewMessages,
      value: stats.newMessages == null ? null : formatCount(stats.newMessages),
      hint: messages ? t.crPeriodActivity(seriesTotal(period(messages)), days) : undefined,
      href: "/admin/messages?status=new",
    });
  }
  if ("totalProducts" in stats) {
    kpis.push({
      key: "products",
      icon: Shirt,
      label: t.crTabProducts,
      value: stats.totalProducts == null ? null : formatCount(stats.totalProducts),
      hint: catalog ? t.crKpiProductsHint(catalog.active, catalog.drafts) : undefined,
      href: "/admin/products",
    });
  }
  if ("roleHolders" in stats) {
    kpis.push({
      key: "team",
      icon: UserRound,
      label: t.crStatRoleHolders,
      value: stats.roleHolders == null ? null : formatCount(stats.roleHolders),
      href: "/admin/team",
    });
  }

  const statusItems: BreakdownItem[] = orders
    ? ORDER_STATUS_VALUES.map((status) => ({ key: status, label: t[orderStatusLabels[status]], value: orders.statuses[status], tone: statusTones[status] }))
    : [];

  const health: HealthItem[] = [];
  if (catalog !== undefined) {
    health.push(
      { key: "photos", label: t.crHealthNoPhotos, count: catalog?.noPhotos.length ?? null, names: catalog?.noPhotos.map((item) => item.name), href: "/admin/products", tone: "check" },
      { key: "alt", label: t.crHealthMissingAlt, count: catalog?.missingAlt.length ?? null, names: catalog?.missingAlt.map((item) => item.name), href: "/admin/products", tone: "check" },
      { key: "stock", label: t.crHealthOutOfStock, count: catalog?.outOfStock.length ?? null, names: catalog?.outOfStock.map((item) => item.name), href: "/admin/products", tone: "check" },
    );
  }
  if (data.drafts !== undefined) {
    health.push({ key: "content", label: t.crHealthContentDrafts, count: data.drafts, href: "/admin/content", tone: "check" });
  }
  if (data.setup) {
    health.push({
      key: "setup",
      label: t.crHealthSetup(data.setup.ready, data.setup.total),
      count: data.setup.total - data.setup.ready,
      names: data.setup.missing.map((label) => t[label]),
      href: "/admin/site",
      tone: "check",
    });
  }
  if (catalog) {
    health.push({ key: "drafts", label: t.crHealthDraftProducts, count: catalog.drafts, href: "/admin/products", tone: "info" });
  }

  const hasAudience = subscribers !== undefined || messages !== undefined;

  return (
    <>
      <Hero name={name}>
        {(orders !== undefined || hasAudience) && (
          <div className="cr-period-switch" role="group" aria-label={t.crOverviewPeriod}>
            {([7, 14, 30] as const).map((value) => <button key={value} type="button" aria-pressed={days === value} onClick={() => setDays(value)}>{t.crPeriodDays(value)}</button>)}
          </div>
        )}
      </Hero>

      {kpis.length > 0 && <KpiCards items={kpis} />}

      {orders !== undefined && (
        <SectionPanel id="cr-revenue-chart" title="crChartSalesTitle" desc="crChartSalesDesc">
          {orders
            ? <BarChart points={period(orders.revenueMinor)} secondary={{ points: period(orders.orders), title: t.crChartOrdersTitle }} title={t.crChartRevenueTitle} empty={t.crChartRevenueEmpty} format={money} formatAxis={(minor) => formatCompact(minor / 100)} />
            : <Unavailable />}
        </SectionPanel>
      )}

      {data.recentOrders !== undefined && <RecentOrders orders={data.recentOrders} />}

      <div className="cr-grid">
        {orders !== undefined && (
          <SectionPanel id="cr-status-chart" title="crChartStatusTitle" desc="crChartStatusDesc">
            {orders ? <DonutChart items={statusItems} title={t.crChartStatusTitle} empty={t.crChartStatusEmpty} /> : <Unavailable />}
          </SectionPanel>
        )}
        {data.sales !== undefined && <TopProducts products={data.sales === null || (!orders && !subscribers && !messages) ? null : rankProducts(data.sales, period(orders?.orders ?? subscribers ?? messages ?? []))} />}
        {subscribers !== undefined && (
          <SectionPanel id="cr-signups-chart" title="crChartSignups">
            {subscribers ? <BarChart points={period(subscribers)} title={t.crChartSignups} empty={t.crChartSignupsEmpty} format={formatCount} formatAxis={formatCompact} /> : <Unavailable />}
          </SectionPanel>
        )}
        {messages !== undefined && (
          <SectionPanel id="cr-messages-chart" title="crChartMessages">
            {messages ? <BarChart points={period(messages)} title={t.crChartMessages} empty={t.crChartMessagesEmpty} format={formatCount} formatAxis={formatCompact} /> : <Unavailable />}
          </SectionPanel>
        )}
        {health.length > 0 && <SiteHealth items={health} />}
        {data.activity !== undefined && <RecentActivity entries={data.activity} />}
      </div>

      <YourAccess role={role} />
    </>
  );
}

export function ControlRoomOverview({ name, role, data }: { name: string; role: MemberRole; data: SectionData<OverviewData> }) {
  if (data.kind === "ready") return <Dashboard name={name} role={role} data={data.data} />;
  // Preview, setup and error states still explain the role, which needs no data.
  return (
    <>
      <Hero name={name} />
      <section className="cr-panel" aria-labelledby="cr-overview-title">
        <SectionGate data={data}>{() => null}</SectionGate>
      </section>
      <YourAccess role={role} />
    </>
  );
}
