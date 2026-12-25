"use client";
import Image from "@/components/store-image";
import { isRemoteImage } from "@/lib/store-mapping";
import Link from "next/link";
import { ChevronRight, PackageOpen, Shirt } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { SectionPanel, EmptyState, StatusPill } from "@/components/control-room/shared";
import { orderStatusLabels } from "@/components/control-room/orders";
import type { AdminOrder } from "@/lib/control-room";
import type { RankedProduct } from "@/lib/dashboard-sales";
import { formatMoney } from "@/lib/cart";
import { formatDate } from "@/lib/i18n";

export function TopProducts({ products }: { products: RankedProduct[] | null }) {
  const { t } = useLanguage();
  return <SectionPanel id="cr-top-sales" title="crTopSales" desc="crTopSalesDesc">
    {products === null ? <EmptyState icon={PackageOpen} title="crLoadErrorTitle" desc="crLoadErrorDesc" /> : !products.length ? <EmptyState icon={Shirt} title="crSalesEmpty" desc="crSalesEmptyDesc" /> : <ol className="cr-top-products">{products.map((product, index) => <li key={product.productId}><span className="cr-product-rank">{index + 1}</span><span className="cr-product-thumb">{product.image ? <Image src={product.image} unoptimized={isRemoteImage(product.image)} alt="" width={48} height={58} /> : <Shirt size={22} />}</span><span className="cr-top-product-copy">{product.href ? <Link href={product.href}>{product.name}</Link> : <strong>{product.name}</strong>}</span><strong className="cr-units">{t.crUnitsSold(product.quantity)}</strong></li>)}</ol>}
  </SectionPanel>;
}

export function RecentOrders({ orders }: { orders: AdminOrder[] | null }) {
  const { t, lang } = useLanguage();
  return <SectionPanel id="cr-recent-orders" title="crRecentOrders" desc="crRecentOrdersDesc" actions={<Link href="/admin/orders" className="cr-link">{t.crViewAll}</Link>}>
    {orders === null ? <EmptyState icon={PackageOpen} title="crLoadErrorTitle" desc="crLoadErrorDesc" /> : !orders.length ? <EmptyState icon={PackageOpen} title="crOrdersEmpty" desc="crOrdersEmptyDesc" /> : (
      <table className="cr-table">
        <thead><tr><th scope="col">{t.accountOrderNumber}</th><th scope="col">{t.crCustomer}</th><th scope="col">{t.accountOrderPlaced}</th><th scope="col">{t.accountOrderStatus}</th><th scope="col" className="is-end">{t.accountOrderTotal}</th><th aria-hidden="true" /></tr></thead>
        <tbody>{orders.map((order) => (
          <tr key={order.publicId} className="is-link">
            <td className="is-main"><Link className="crs-row-link" href={`/admin/orders/${encodeURIComponent(order.publicId)}`}>{order.publicId}</Link></td>
            <td data-label={t.crCustomer} className="cr-break">{order.customerEmail}</td>
            <td data-label={t.accountOrderPlaced}><time dateTime={order.createdAt}>{formatDate(order.createdAt, lang)}</time></td>
            <td data-label={t.accountOrderStatus}><StatusPill tone={order.status}>{t[orderStatusLabels[order.status]]}</StatusPill></td>
            <td data-label={t.accountOrderTotal} className="is-end"><strong className="cr-amount">{formatMoney(order.totalMinor, order.currency)}</strong></td>
            <td className="cr-row-go"><ChevronRight aria-hidden="true" /></td>
          </tr>
        ))}</tbody>
      </table>
    )}
  </SectionPanel>;
}
