"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";

import type { AuthActionState } from "@/app/auth/actions";
import { AuthForm } from "@/components/auth-form";
import { CodeInput } from "@/components/code-input";
import { ResendButton } from "@/components/forgot-password-flow";
import { useLanguage } from "@/components/language-provider";
import { localizeServerMessage } from "@/lib/i18n";

type AuthAction = (state: AuthActionState, formData: FormData) => Promise<AuthActionState>;

const initialState: AuthActionState = { message: "", status: "idle" };

/**
 * Details first, then the emailed code. The details stay in memory and go up
 * again with the code, so the password that counts is the one typed by the
 * person who can read the inbox.
 */
export function SignupFlow({ signupAction, verifyAction, google, children }: {
  signupAction: AuthAction;
  verifyAction: AuthAction;
  google: ReactNode;
  children: ReactNode;
}) {
  const { t, lang } = useLanguage();
  const [sent, setSent] = useState<{ details: FormData; email: string; sentAt: number; existing: boolean } | null>(null);
  const [lastAction, setLastAction] = useState<"signup" | "resend" | "verify">("signup");
  const [resendState, resendFormAction, resending] = useActionState(send, initialState);
  const [verifyState, verifyFormAction, verifying] = useActionState(verifyAction, initialState);

  async function send(state: AuthActionState, details: FormData) {
    const result = await signupAction(state, details);
    if (result.status === "success" && result.email) {
      setSent({ details, email: result.email, sentAt: result.sentAt ?? 0, existing: result.existing ?? false });
    }
    return result;
  }

  const submitCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!sent) return;
    const formData = new FormData(event.currentTarget);
    for (const [name, value] of sent.details) formData.set(name, value);
    setLastAction("verify");
    startTransition(() => verifyFormAction(formData));
  };

  const resend = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!sent) return;
    setLastAction("resend");
    startTransition(() => resendFormAction(sent.details));
  };

  const differentEmail = (
    <button className="auth-text-button" type="button" onClick={() => { setSent(null); setLastAction("signup"); }}>
      {t.resetDifferentEmail}
    </button>
  );
  const status = lastAction === "verify" ? verifyState : resendState;

  return (
    <>
      {/* Hidden rather than removed, so going back keeps what was typed. */}
      <div hidden={sent !== null}>
        <header className="auth-heading">
          <h1>{t.signupTitle}</h1>
          <p>{t.signupDesc}</p>
        </header>
        {google}
        <AuthForm action={send} mode="signup" />
        {children}
      </div>

      {sent?.existing && (
        <div className="reset-code-step" role="status">
          <header className="auth-heading">
            <h1>{t.signupExistingTitle}</h1>
            <p>
              <strong className="reset-code-email">{sent.email}</strong>
              {t.signupExistingNote}
            </p>
          </header>
          <div className="auth-form">
            <Link className="button button-primary auth-submit" href="/login">{t.signupSignIn}</Link>
          </div>
          <p className="auth-switch"><Link href="/forgot-password">{t.authForgotLink}</Link></p>
          <div className="reset-code-actions">{differentEmail}</div>
        </div>
      )}

      {sent && !sent.existing && (
        <div className="reset-code-step">
          <header className="auth-heading">
            <h1>{t.resetCodeTitle}</h1>
            <p>
              {t.resetCodeSentLead}
              <strong className="reset-code-email">{sent.email}</strong>
              {t.signupCodeSentNote}
            </p>
          </header>

          <form className="auth-form" onSubmit={submitCode}>
            <CodeInput name="token" disabled={verifying} />
            <button className="button button-primary auth-submit" type="submit" disabled={verifying}>
              {verifying ? t.resetVerifying : t.signupVerify}
            </button>
          </form>

          <p
            className={`auth-status${status.status === "error" ? " is-error" : ""}`}
            role={status.status === "error" ? "alert" : "status"}
            aria-live="polite"
          >
            {lastAction === "signup" ? t.resetCheckSpam : localizeServerMessage(status.message, lang)}
          </p>

          <div className="reset-code-actions">
            <form onSubmit={resend}>
              <ResendButton key={sent.sentAt} pending={resending} />
            </form>
            {differentEmail}
          </div>

          <p className="auth-switch">
            {t.signupHaveAccount} <Link href="/login">{t.signupSignIn}</Link>
            {" · "}
            <Link href="/forgot-password">{t.authForgotLink}</Link>
          </p>
        </div>
      )}
    </>
  );
}
