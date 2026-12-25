"use client";

import Link from "next/link";
import { startTransition, useState } from "react";
import { Search, Trash2, UserRoundX } from "lucide-react";

import { deleteAccountAsAdminAction } from "@/app/admin/account-actions";
import { ConfirmDialog } from "@/components/control-room/confirm-dialog";
import { ActionStatus, EmptyState, SectionGate, SectionPanel } from "@/components/control-room/shared";
import { useCrForm } from "@/components/control-room/store-shared";
import { useLanguage } from "@/components/language-provider";
import { ReviewAvatar } from "@/components/review-avatar";
import { RoleBadge } from "@/components/role-badge";
import type { AccountList, SiteAccount } from "@/lib/control-room";
import type { SectionData } from "@/lib/control-room-validation";
import { formatDate, type TextKey } from "@/lib/i18n";
import { isStaff } from "@/lib/roles";

type AccountRow = SiteAccount & { canDelete: boolean };
export type AccountsData = Omit<AccountList, "accounts"> & { accounts: AccountRow[] };

const ROWS = 50;
type Filter = "all" | "recent" | "never";
const filters: { value: Filter; label: TextKey }[] = [
  { value: "all", label: "crFilterAll" },
  { value: "recent", label: "crAccountsRecent" },
  { value: "never", label: "crAccountsNever" },
];

function DeleteAccountButton({ account }: { account: AccountRow }) {
  const { t } = useLanguage();
  const { state, formAction, pending } = useCrForm(deleteAccountAsAdminAction);
  const [asking, setAsking] = useState(false);

  function remove() {
    setAsking(false);
    const data = new FormData();
    data.set("id", account.id);
    startTransition(() => formAction(data));
  }

  return (
    <div className="crs-delete is-compact">
      <button className="crs-danger-button" type="button" disabled={pending} onClick={() => setAsking(true)} aria-label={`${t.crsDelete}: ${account.email}`}>
        <Trash2 aria-hidden="true" />
        {pending ? t.crsDeleting : t.crsDelete}
      </button>
      <ActionStatus state={state} />
      {asking && (
        <ConfirmDialog
          title={t.accountDeleteTitle}
          question={t.crAccountDeleteConfirm(account.email)}
          confirmLabel={t.accountDeleteTitle}
          onCancel={() => setAsking(false)}
          onConfirm={remove}
        />
      )}
    </div>
  );
}

function AccountsTable({ viewerId, data }: { viewerId: string; data: AccountsData }) {
  const { t, lang } = useLanguage();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(ROWS);

  // Searched here, so nobody's email ends up in an address or a server log.
  const words = query.trim().toLowerCase();
  const matches = data.accounts.filter((account) =>
    (filter === "all" || (filter === "recent" ? account.recent : account.lastSignIn === null))
    && (!words || account.email.toLowerCase().includes(words) || account.name.toLowerCase().includes(words)));

  return (
    <>
      <ul className="cr-counts">
        <li><strong>{data.accounts.length}</strong><span>{t.crAccountsTotal}</span></li>
        <li><strong>{data.recent}</strong><span>{t.crAccountsRecent}</span></li>
        <li><strong>{data.joined}</strong><span>{t.crAccountsJoined}</span></li>
      </ul>
      <div className="cr-find-form">
        <label>
          <span>{t.crAccountsSearch}</span>
          <input type="search" value={query} autoComplete="off" spellCheck={false} onChange={(event) => { setQuery(event.target.value); setShown(ROWS); }} />
        </label>
      </div>
      <div className="cr-filter" role="group" aria-label={t.crAccountsFilter}>
        {filters.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={value === filter} onClick={() => { setFilter(value); setShown(ROWS); }}>{t[label]}</button>
        ))}
      </div>
      {matches.length === 0
        ? <EmptyState icon={words ? Search : UserRoundX} title="crAccountsEmpty" desc="crAccountsEmptyDesc" />
        : (
          <table className="cr-table cr-accounts-table">
            <thead>
              <tr>
                <th scope="col">{t.crAccountsPerson}</th>
                <th scope="col">{t.crAccountsMethod}</th>
                <th scope="col">{t.crAccountsLastSignIn}</th>
                <th scope="col">{t.crAccountsJoinedOn}</th>
                <th scope="col" className="is-end"><span className="sr-only">{t.crsDelete}</span></th>
              </tr>
            </thead>
            <tbody>
              {matches.slice(0, shown).map((account) => (
                <tr key={account.id}>
                  <td className="is-main">
                    <div className="cr-account">
                      <ReviewAvatar id={account.id} photo={account.photo} />
                      <div>
                        <strong>{account.name}</strong>
                        {account.id === viewerId && <span className="cr-you"> {t.crYou}</span>}
                        <span className="cr-account-email">{account.email}</span>
                        {account.role && <RoleBadge role={account.role} />}
                      </div>
                    </div>
                  </td>
                  <td data-label={t.crAccountsMethod}>
                    <div>
                      {[account.google && "Google", account.password && t.crAccountsPassword].filter(Boolean).join(", ") || "–"}
                      {!account.confirmed && <small className="cr-account-note">{t.crAccountsUnconfirmed}</small>}
                    </div>
                  </td>
                  <td data-label={t.crAccountsLastSignIn}>{account.lastSignIn ? <time dateTime={account.lastSignIn}>{formatDate(account.lastSignIn, lang)}</time> : t.crAccountsNever}</td>
                  <td data-label={t.crAccountsJoinedOn}>{account.createdAt ? <time dateTime={account.createdAt}>{formatDate(account.createdAt, lang)}</time> : "–"}</td>
                  <td className="is-end">
                    {account.canDelete
                      ? <DeleteAccountButton account={account} />
                      : isStaff(account.role) && account.id !== viewerId && account.role !== "web_dev" && <Link href="/admin/team">{t.crAccountsManageRole}</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      {matches.length > shown && <button className="button button-secondary cr-accounts-more" type="button" onClick={() => setShown(shown + ROWS)}>{t.crAccountsMore}</button>}
      {data.truncated && <p className="cr-muted">{t.crTeamTruncated}</p>}
    </>
  );
}

export function ControlRoomAccounts({ viewerId, data }: { viewerId: string; data: SectionData<AccountsData> }) {
  return (
    <SectionPanel page id="cr-accounts-title" title="crAccountsTitle" desc="crAccountsDesc">
      <SectionGate data={data}>{(accounts) => <AccountsTable viewerId={viewerId} data={accounts} />}</SectionGate>
    </SectionPanel>
  );
}
