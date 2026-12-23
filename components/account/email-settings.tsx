"use client";

import { Mail } from "lucide-react";
import { useEffect, useRef } from "react";

import { changeEmailAction } from "@/app/account/actions";
import { FormStatus } from "@/components/account/form-status";
import { SettingRow } from "@/components/account/setting-row";
import { useAccountForm } from "@/components/account/use-account-form";
import { useLanguage } from "@/components/language-provider";

export function EmailSettings({ email }: { email: string }) {
  const { t } = useLanguage();
  const { state, formAction, pending, onSubmit } = useAccountForm(changeEmailAction);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <SettingRow icon={<Mail aria-hidden="true" />} title={t.accountEmailTitle} value={email}>
      <p>{t.accountEmailDesc}</p>
      <form ref={formRef} className="account-form" action={formAction} onSubmit={onSubmit}>
        <label className="auth-field">
          <span>{t.accountNewEmail}</span>
          <input
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            inputMode="email"
            placeholder={t.authEmailPlaceholder}
          />
        </label>
        <div className="account-form-actions">
          <button className="button button-primary" type="submit" disabled={pending}>
            {pending ? t.accountEmailPending : t.accountEmailIdle}
          </button>
          <FormStatus state={state} />
        </div>
      </form>
    </SettingRow>
  );
}
