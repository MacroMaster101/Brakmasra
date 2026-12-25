"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Expand, X } from "lucide-react";
import { useDirtyForms, useLeaveQuestion } from "@/components/control-room/editor-guard";
import { EditorLifecycle } from "@/components/control-room/editor-lifecycle";
import { useLanguage } from "@/components/language-provider";
import { lockPageScroll } from "@/lib/page-scroll-lock";
import type { TextKey } from "@/lib/i18n";

/** Native focus trapping, independent form scrolling and a safe close for unsaved work. */
export function EditorDialog({ title, children, onClose, fullPageHref }: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  fullPageHref?: string;
}) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { dirty, pending, lifecycle, capture } = useDirtyForms(ref);
  const { ask, question } = useLeaveQuestion(dirty);

  useEffect(() => {
    const dialog = ref.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    close.current?.focus();
    const release = lockPageScroll();
    return () => {
      dialog?.close();
      release();
      requestAnimationFrame(() => {
        if (previousFocus instanceof HTMLElement && previousFocus.isConnected && !document.querySelector("dialog[open]")) previousFocus.focus({ preventScroll: true });
      });
    };
  }, []);

  const requestClose = () => {
    if (pending) return;
    if (dirty) ask(onClose);
    else onClose();
  };

  return <EditorLifecycle.Provider value={lifecycle}>
    <dialog
      ref={ref}
      className="cr-editor-dialog"
      aria-labelledby={id}
      onCancel={(event) => {
        // A question inside the editor and a closed file picker send "cancel" up to here too.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        requestClose();
      }}
      onClose={(event) => {
        // Browsers close a dialog themselves when Escape is pressed again and again, so it opens again before asking.
        if (event.target !== event.currentTarget || event.currentTarget.open) return;
        event.currentTarget.showModal();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) requestClose();
      }}
    >
      <header className="cr-editor-heading">
        <h2 id={id}>{title}</h2>
        <div className="cr-editor-tools">
          {fullPageHref && !dirty && !pending && <a href={fullPageHref} className="cr-editor-icon" aria-label={t.crEditorFull} title={t.crEditorFull}><Expand aria-hidden="true" /></a>}
          <button ref={close} className="cr-editor-icon" type="button" disabled={pending} onClick={requestClose} aria-label={t.crEditorClose} title={t.crEditorClose}><X aria-hidden="true" /></button>
        </div>
      </header>
      <div className="cr-editor-body" {...capture}>{children}</div>
    </dialog>
    {question}
  </EditorLifecycle.Provider>;
}

export function RouteEditorDialog({ title, fullPageHref, children }: { title: TextKey; fullPageHref: string; children: ReactNode }) {
  const router = useRouter();
  const { t } = useLanguage();
  return <EditorDialog title={t[title]} fullPageHref={fullPageHref} onClose={() => router.back()}>{children}</EditorDialog>;
}
