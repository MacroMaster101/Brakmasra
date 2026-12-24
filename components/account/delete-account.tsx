"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import type { AccountActionState } from "@/app/account/actions";
import { deleteAccountAction } from "@/app/account/delete-action";
import { FormStatus } from "@/components/account/form-status";
import { SettingRow } from "@/components/account/setting-row";
import { useAccountForm } from "@/components/account/use-account-form";
import { CodeInput } from "@/components/code-input";
import { useLanguage } from "@/components/language-provider";
import { PasswordInput } from "@/components/password-input";

/** Asks for the password, or the email address and then an emailed code on accounts that only use Google. */
export function DeleteAccount({ email, hasPassword, hasRole }: { email: string; hasPassword: boolean; hasRole: boolean }) {
  const { t } = useLanguage();
  const { state, formAction, pending, onSubmit } = useAccountForm(deleteAccountAction);
  // Cancelling the code step sets aside the state that opened it until the next submit.
  const [dismissed, setDismissed] = useState<AccountActionState | null>(null);
  const active = state !== dismissed;
  const awaitingCode = !hasPassword && active && (state.status === "reauth" || Boolean(state.codeRequired));
  const [before, after] = t.accountReauthDesc(email).split(email);
  const icon = <Trash2 aria-hidden="true" />;
  if (hasRole) return <SettingRow icon={icon} title={t.accountDeleteTitle} value={t.accountDeleteRole} />;

  return (
    <SettingRow icon={icon} title={t.accountDeleteTitle} value={t.accountDeleteDesc}>
      <p>{t.accountDeleteWarning}</p>
      <form className="account-form" action={formAction} onSubmit={onSubmit}>
        {hasPassword
          ? <PasswordInput name="currentPassword" label={t.accountCurrentPassword} autoComplete="current-password" minLength={1} />
          : (
            <div className="account-form-fields" hidden={awaitingCode}>
              <label className="auth-field">
                <span>{t.accountDeleteEmail(email)}</span>
                <input name="email" type="email" required maxLength={254} autoComplete="off" spellCheck={false} />
              </label>
            </div>
          )}
        {awaitingCode && (
          <div className="account-code-step">
            <h3>{t.accountReauthTitle}</h3>
            <p>{before}<strong>{email}</strong>{after}</p>
            <CodeInput name="code" disabled={pending} />
          </div>
        )}
        <div className="account-form-actions">
          <button className="button account-delete-button" type="submit" disabled={pending}>
            {hasPassword || awaitingCode
              ? pending ? t.accountDeletePending : t.accountDeleteIdle
              : pending ? t.accountDeleteSending : t.accountDeleteSendCode}
          </button>
          {awaitingCode && (
            <>
              <button className="auth-text-button" type="submit" name="resend" value="1" formNoValidate disabled={pending}>{t.accountReauthResend}</button>
              <button className="auth-text-button account-cancel" type="button" disabled={pending} onClick={() => setDismissed(state)}>{t.accountReauthCancel}</button>
            </>
          )}
          <FormStatus state={state} hidden={!active} />
        </div>
      </form>
    </SettingRow>
  );
}
