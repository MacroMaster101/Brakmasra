"use client";
import { RoundedSelect } from "@/components/control-room/rounded-select";

import { Resettable } from "@/components/control-room/resettable";
import { resolveOrderStockAction, updateOrderAction } from "@/app/admin/store-actions";
import { orderStatusLabels } from "@/components/control-room/orders";
import { ActionStatus, SectionGate, SectionPanel, StatusPill } from "@/components/control-room/shared";
import { BackLink, Field, SaveBar, useCrForm } from "@/components/control-room/store-shared";
import { EditorGuard } from "@/components/control-room/editor-guard";
import { useLanguage } from "@/components/language-provider";
import { formatMoney } from "@/lib/cart";
import type { SectionData } from "@/lib/control-room-validation";
import { formatDate } from "@/lib/i18n";
import { nextOrderStatuses } from "@/lib/order-status";
import type { AdminOrderDetail } from "@/lib/store-admin";

function OrderManageForm({ order, canManage, reset }: { order: AdminOrderDetail; canManage: boolean; reset: () => void }) {
  const { t } = useLanguage();
  const { state, formAction, pending, onSubmit } = useCrForm(updateOrderAction);
  return (
    <form className="crs-form" action={formAction} onSubmit={onSubmit}>
      <input type="hidden" name="publicId" value={order.publicId} />
      <input type="hidden" name="revision" value={order.updatedAt} />
      <fieldset className="crs-fieldset" disabled={!canManage || pending}>
        <legend className="sr-only">{t.crsFulfilment}</legend>
          <div className="crs-section-fields">
        <div className="crs-grid">
          <Field label="crStatus" hint={order.paymentProvider ? "crsOrderOnlineHint" : "crsOrderStatusHint"}>
            <RoundedSelect key={order.status} name="status" defaultValue={order.status}>
              {nextOrderStatuses(order.status, Boolean(order.paymentProvider), Boolean(order.paymentIssue)).map((value) => <option key={value} value={value}>{t[orderStatusLabels[value]]}</option>)}
            </RoundedSelect>
          </Field>
          <Field label="crsTracking" hint="crsTrackingHint">
            <input name="trackingNumber" maxLength={100} defaultValue={order.trackingNumber} />
          </Field>
          <Field label="crsAdminNote" hint="crsAdminNoteHint" wide>
            <textarea name="adminNote" maxLength={1000} rows={3} defaultValue={order.adminNote} />
          </Field>
        </div>

          </div></fieldset>
      <SaveBar pending={pending} state={state} canManage={canManage} label="crSaveSection" onReset={reset} />
    </form>
  );
}

/** For an order paid after its stock was sold. It can't be marked sent until one of these is recorded. */
function OrderStockForm({ order }: { order: AdminOrderDetail }) {
  const { t } = useLanguage();
  const { state, formAction, pending, onSubmit } = useCrForm(resolveOrderStockAction);
  return (
    <form className="crs-form" action={formAction} onSubmit={onSubmit}>
      <input type="hidden" name="publicId" value={order.publicId} />
      <input type="hidden" name="revision" value={order.updatedAt} />
      <fieldset className="crs-fieldset" disabled={pending}>
        <legend>{t.crsResolveTitle}</legend>
        <div className="crs-section-fields">
          <Field label="crsResolveNote" hint="crsResolveNoteHint" wide>
            <textarea name="note" maxLength={500} rows={2} />
          </Field>
        </div>
      </fieldset>
      <div className="crs-savebar">
        <button className="button button-primary" type="submit" name="method" value="reallocate" disabled={pending}>{t.crsResolveStock}</button>
        <button className="button button-secondary" type="submit" name="method" value="manual" disabled={pending}>{t.crsResolveManual}</button>
        <ActionStatus state={state} />
      </div>
    </form>
  );
}

export function ControlRoomOrderDetail({ data, canManage }: { data: SectionData<AdminOrderDetail>; canManage: boolean }) {
  const { t, lang } = useLanguage();
  return (
    <EditorGuard>
      <BackLink href="/admin/orders" label="crsBackToOrders" />
      <SectionGate data={data}>
        {(order) => (
          <>
            <SectionPanel
              page
              id="crs-order-title"
              title="crsOrderTitle"
              desc="crsOrderDesc"
              actions={<StatusPill tone={order.status}>{t[orderStatusLabels[order.status]]}</StatusPill>}
            >
              {order.paymentIssue && (
                <p className="crs-notice is-error" role="alert">
                  {order.paymentIssue === "stock_unavailable" ? t.crsIssueStock : t.crsIssueAmount}
                </p>
              )}
              <dl className="crs-facts">
                <div><dt>{t.accountOrderNumber}</dt><dd className="cr-mono">{order.publicId}</dd></div>
                <div><dt>{t.accountOrderPlaced}</dt><dd><time dateTime={order.createdAt}>{formatDate(order.createdAt, lang)}</time></dd></div>
                <div>
                  <dt>{t.crCustomer}</dt>
                  <dd className="cr-break"><a href={`mailto:${encodeURIComponent(order.customerEmail)}`}>{order.customerEmail}</a></dd>
                </div>
                {order.paymentProvider && <div><dt>{t.crsPayment}</dt><dd>{order.paymentProvider}</dd></div>}
              </dl>

              <h3 className="crs-subheading">{t.crsItems}</h3>
              {order.items.length === 0
                ? <p className="crs-legend-note">{t.crsNoItems}</p>
                : (
                  <table className="cr-table">
                    <thead>
                      <tr>
                        <th scope="col">{t.crsProduct}</th>
                        <th scope="col">{t.crsQuantity}</th>
                        <th scope="col" className="is-end">{t.crsPrice}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.items.map((item) => (
                        <tr key={item.id}>
                          <td className="is-main">
                            <strong>{item.productName}</strong>
                            {item.variantLabel && <small className="crs-block">{item.variantLabel}</small>}
                          </td>
                          <td data-label={t.crsQuantity}>× {item.quantity}</td>
                          <td data-label={t.crsPrice} className="is-end"><span className="cr-amount">{formatMoney(item.unitPriceMinor * item.quantity, order.currency)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

              <dl className="crs-totals">
                <div><dt>{t.crsSubtotal}</dt><dd>{formatMoney(order.subtotalMinor, order.currency)}</dd></div>
                <div><dt>{t.crsShipping}</dt><dd>{formatMoney(order.shippingMinor, order.currency)}</dd></div>
                {order.taxMinor > 0 && <div><dt>{t.crsTax}</dt><dd>{formatMoney(order.taxMinor, order.currency)}</dd></div>}
                <div className="is-total"><dt>{t.accountOrderTotal}</dt><dd>{formatMoney(order.totalMinor, order.currency)}</dd></div>
              </dl>

              <h3 className="crs-subheading">{t.crsShippingAddress}</h3>
              {order.shippingAddress.length === 0
                ? <p className="crs-legend-note">{t.crsNoAddress}</p>
                : (
                  <dl className="crs-facts">
                    {order.shippingAddress.map((line) => (
                      <div key={line.label}><dt className="cr-mono">{line.label.replace(/_/g, " ")}</dt><dd className="cr-break">{line.value}</dd></div>
                    ))}
                  </dl>
                )}
            </SectionPanel>

            <SectionPanel id="crs-order-manage" title="crsFulfilment" desc={canManage ? "crsFulfilmentDesc" : "crsFulfilmentViewDesc"}>
              {canManage && order.status === "paid" && order.paymentIssue === "stock_unavailable" && <OrderStockForm order={order} />}
              <Resettable key={order.id}>{reset => <OrderManageForm order={order} canManage={canManage} reset={reset} />}</Resettable>
            </SectionPanel>
          </>
        )}
      </SectionGate>
    </EditorGuard>
  );
}
