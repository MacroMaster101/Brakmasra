"use client";

import { X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";

import { usePagePath } from "@/components/content-provider";
import { useLanguage } from "@/components/language-provider";
import { accountTitleKey, canHoldAccountDialog, isAccountPath } from "@/lib/page-path";
import { lockPageScroll } from "@/lib/page-scroll-lock";

/** Profile, orders or settings over the current page. */
export function AccountDialog({ children }: { children: ReactNode }) {
  // The router keeps this mounted after leaving /account, so the address decides whether it shows.
  const open = isAccountPath(usePathname());
  const hasPage = canHoldAccountDialog(usePagePath());

  useEffect(() => {
    // Straight after signing in, or from the full account page: load the full page instead.
    if (open && !hasPage) window.location.replace(window.location.href);
  }, [open, hasPage]);

  return open && hasPage ? <OpenDialog>{children}</OpenDialog> : null;
}

function OpenDialog({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    if (!dialog?.open) dialog?.showModal();
    const release = lockPageScroll();
    return () => {
      release();
      requestAnimationFrame(() => { if (opener instanceof HTMLElement && opener.isConnected && !document.querySelector("dialog[open]")) opener.focus({ preventScroll: true }); });
    };
  }, []);

  useEffect(() => { dialogRef.current?.scrollTo({ top: 0 }); }, [pathname]);

  /** Going back restores the address of the page behind, filters included. */
  function close() {
    if (closing.current) return;
    closing.current = true;
    router.back();
  }

  function onBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
  }

  return (
    <dialog
      ref={dialogRef}
      className="store-dialog account-dialog"
      aria-labelledby="account-dialog-title"
      onMouseDown={onBackdrop}
      onCancel={(event) => {
        // Choosing no file also sends "cancel" up from the file picker.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
      onClose={close}
    >
      <div className="account-dialog-head">
        <h2 id="account-dialog-title">{t[accountTitleKey(pathname)]}</h2>
        <button className="icon-button" type="button" onClick={close} aria-label={t.storeClose}><X aria-hidden="true" /></button>
      </div>
      <div className="account-dialog-body account-content">{children}</div>
    </dialog>
  );
}
