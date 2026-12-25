"use client";

import { useActionState } from "react";
import { Download, Info, MailX } from "lucide-react";

import { deleteSubscriberAction } from "@/app/admin/actions";

import { ActionStatus, EmptyState, SectionGate, SectionPanel, StatusPill } from "@/components/control-room/shared";
import { DeleteForm, idleState } from "@/components/control-room/store-shared";
import { useLanguage } from "@/components/language-provider";
import type { Subscriber, SubscriberCounts } from "@/lib/control-room";
import { SUBSCRIBER_STATUSES, type SectionData, type SubscriberStatus } from "@/lib/control-room-validation";
import { formatDate, type TextKey } from "@/lib/i18n";

const statusLabels: Record<SubscriberStatus, TextKey> = {
  pending: "crSubStatusPending",
  active: "crSubStatusActive",
  unsubscribed: "crSubStatusUnsubscribed",
};

/** For a removal request: works for any address, not only the newest ones listed below. */
function RemoveByEmail() {
  const { t } = useLanguage();
  const [state, formAction, pending] = useActionState(deleteSubscriberAction, idleState);
  return (
    <form className="cr-find-form" action={formAction}>
      <label>
        <span>{t.crsRemoveByEmail}</span>
        <input type="email" name="email" required maxLength={254} autoComplete="off" spellCheck={false} />
      </label>
      <button className="button button-secondary" type="submit" disabled={pending}>
        <MailX aria-hidden="true" />
        {pending ? t.crsDeleting : t.crsRemove}
      </button>
      <ActionStatus state={state} />
    </form>
  );
}

export type SubscribersData = { subscribers: Subscriber[]; counts: SubscriberCounts | null };

export function ControlRoomSubscribers({ data, canManage }: { data: SectionData<SubscribersData>; canManage: boolean }) {
  const { t, lang } = useLanguage();

  return (
    <SectionPanel
      page
      id="cr-subscribers-title"
      title="crSubscribersTitle"
      desc="crSubscribersDesc"
      actions={canManage && data.kind === "ready" && data.data.subscribers.length > 0 ? (
        // Plain links: the download is checked again on the server.
        <>
          <a className="button button-secondary" href="/admin/subscribers/export" download>
            <Download aria-hidden="true" />
            {t.crsExportConfirmed}
          </a>
          <a className="button button-secondary" href="/admin/subscribers/export?list=all" download>
            <Download aria-hidden="true" />
            {t.crsExportAll}
          </a>
        </>
      ) : null}
    >
      <SectionGate data={data}>
        {({ subscribers, counts }) => (
          <>
            {counts && (
              <ul className="cr-counts">
                {SUBSCRIBER_STATUSES.map((status) => (
                  <li key={status} className={`is-${status}`}>
                    <strong>{counts[status]}</strong>
                    <span>{t[statusLabels[status]]}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="cr-note"><Info aria-hidden="true" /><span>{t.crSubscribersWaitlistNote}</span></p>
            {canManage && <RemoveByEmail />}
            {subscribers.length === 0
              ? <EmptyState icon={MailX} title="crSubscribersEmpty" desc="crSubscribersEmptyDesc" />
              : (
                <table className="cr-table">
                  <thead>
                    <tr>
                      <th scope="col">{t.accountEmail}</th>
                      <th scope="col">{t.crStatus}</th>
                      <th scope="col">{t.crConsented}</th>
                      {canManage && <th scope="col" className="is-end"><span className="sr-only">{t.crsRemove}</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {subscribers.map((subscriber) => (
                      <tr key={subscriber.id}>
                        <td className="is-main cr-break">{subscriber.email}</td>
                        <td data-label={t.crStatus}>
                          <StatusPill tone={subscriber.status}>{t[statusLabels[subscriber.status]]}</StatusPill>
                        </td>
                        <td data-label={t.crConsented}>
                          <time dateTime={subscriber.consentedAt}>{formatDate(subscriber.consentedAt, lang)}</time>
                        </td>
                        {canManage && (
                          <td className="is-end">
                            <DeleteForm action={deleteSubscriberAction} id={subscriber.id} confirm="crsDeleteSubscriberConfirm" label="crsRemove" compact />
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
          </>
        )}
      </SectionGate>
    </SectionPanel>
  );
}
