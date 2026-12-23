"use client";

import { Trash2 } from "lucide-react";

import { deleteAccountAction } from "@/app/account/delete-action";
import { FormStatus } from "@/components/account/form-status";
import { SettingRow } from "@/components/account/setting-row";
import { useAccountForm } from "@/components/account/use-account-form";
import { useLanguage } from "@/components/language-provider";
import { PasswordInput } from "@/components/password-input";

/** Asks for the password, or the email address on accounts that only use Google. */
export function DeleteAccount({ email, hasPassword, hasRole }: { email: string; hasPassword: boolean; hasRole: boolean }) {
  const { t } = useLanguage();
  const { state, formAction, pending, onSubmit } = useAccountForm(deleteAccountAction);
  const icon = <Trash2 aria-hidden="true" />;
  if (hasRole) return <SettingRow icon={icon} title={t.accountDeleteTitle} value={t.accountDeleteRole} />;

  return (
    <SettingRow icon={icon} title={t.accountDeleteTitle} value={t.accountDeleteDesc}>
      <p>{t.accountDeleteWarning}</p>
      <form className="account-form" action={formAction} onSubmit={onSubmit}>
        {hasPassword
          ? <PasswordInput name="currentPassword" label={t.accountCurrentPassword} autoComplete="current-password" minLength={1} />
          : (
            <label className="auth-field">
              <span>{t.accountDeleteEmail(email)}</span>
              <input name="email" type="email" required maxLength={254} autoComplete="off" spellCheck={false} />
            </label>
          )}
        <div className="account-form-actions">
          <button className="button account-delete-button" type="submit" disabled={pending}>
            {pending ? t.accountDeletePending : t.accountDeleteIdle}
          </button>
          <FormStatus state={state} />
        </div>
      </form>
    </SettingRow>
  );
}
