"use client";

import { updateProfileAction } from "@/app/account/actions";
import { FormStatus } from "@/components/account/form-status";
import { useAccountForm } from "@/components/account/use-account-form";
import { useLanguage } from "@/components/language-provider";
import { PhoneField } from "@/components/phone-field";

type ProfileFormProps = {
  name: string;
  phoneCountry: string;
  phoneNumber: string;
};

export function ProfileForm({ name, phoneCountry, phoneNumber }: ProfileFormProps) {
  const { t } = useLanguage();
  const { state, formAction, pending, onSubmit } = useAccountForm(updateProfileAction);

  return (
    <section className="account-section" aria-label={t.accountProfileTitle}>
      <form className="account-form is-split" action={formAction} onSubmit={onSubmit}>
        <label className="auth-field">
          <span>{t.authName}</span>
          <input
            name="displayName"
            type="text"
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
            defaultValue={name}
            placeholder={t.authNamePlaceholder}
          />
        </label>

        <PhoneField optional defaultCountry={phoneCountry} defaultNumber={phoneNumber} hint={t.authPhoneHint} />

        <div className="account-form-actions">
          <button className="button button-primary" type="submit" disabled={pending}>
            {pending ? t.accountSavePending : t.accountSaveIdle}
          </button>
          <FormStatus state={state} />
        </div>
      </form>
    </section>
  );
}
