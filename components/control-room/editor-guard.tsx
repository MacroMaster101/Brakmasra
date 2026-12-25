"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { ConfirmDialog } from "@/components/control-room/confirm-dialog";
import { EditorLifecycle, editorReset, formIdentity, useEditorLifecycle } from "@/components/control-room/editor-lifecycle";
import { useLanguage } from "@/components/language-provider";

/** Which forms hold unsaved work, and whether a save is running. `root` is the element around the forms. */
export function useDirtyForms(root: React.RefObject<HTMLElement | null>) {
  const [forms, setForms] = useState<ReadonlySet<HTMLFormElement>>(new Set());
  const [pendingCount, setPendingCount] = useState(0);
  const mark = useCallback((form: HTMLFormElement) => setForms((current) => new Set(current).add(form)), []);
  const clear = useCallback((key: string) => setForms((current) => { const next = new Set([...current].filter((form) => formIdentity(form) !== key)); return next.size === current.size ? current : next; }), []);

  useEffect(() => {
    const element = root.current;
    const onReset = (event: Event) => { if (event.target instanceof HTMLFormElement) clear(formIdentity(event.target)); };
    const onDirty = (event: Event) => { const form = event.target instanceof HTMLElement ? event.target.closest("form") : null; if (form) mark(form); };
    element?.addEventListener("cr-section-reset", onReset);
    element?.addEventListener("cr-section-dirty", onDirty);
    return () => {
      element?.removeEventListener("cr-section-reset", onReset);
      element?.removeEventListener("cr-section-dirty", onDirty);
    };
  }, [root, mark, clear]);

  // A form that is taken off the page, like a deleted photo's, holds nothing left to save.
  useEffect(() => {
    if (!root.current || forms.size === 0) return;
    const removals = new MutationObserver(() => setForms((current) => {
      const next = new Set([...current].filter((form) => form.isConnected));
      return next.size === current.size ? current : next;
    }));
    removals.observe(root.current, { childList: true, subtree: true });
    return () => removals.disconnect();
  }, [root, forms]);

  const lifecycle = useMemo(() => ({
    start: () => setPendingCount((count) => count + 1),
    finish: (saved: boolean, form?: string) => { setPendingCount((count) => Math.max(0, count - 1)); if (saved && form) clear(form); },
  }), [clear]);

  const capture = {
    onResetCapture: (event: SyntheticEvent) => { if (event.target instanceof HTMLFormElement) editorReset(event.target); },
    onChangeCapture: (event: SyntheticEvent) => {
      const target = event.target as HTMLElement;
      const form = target.closest("form");
      if (form && !(target instanceof HTMLInputElement && target.type === "search")) mark(form);
    },
  };

  return { dirty: forms.size > 0, pending: pendingCount > 0, lifecycle, capture };
}

type Traversal = Event & { navigationType: string; destination: { key: string }; cancelable: boolean };
type NavigationApi = EventTarget & { traverseTo: (key: string) => unknown };

/**
 * Asks before unsaved work is lost to a link, the Back button, a reload or a closed tab.
 * Browsers without the Navigation API still ask for links, reloads and closed tabs.
 */
export function useLeaveQuestion(dirty: boolean, onPage = false) {
  const { t } = useLanguage();
  const router = useRouter();
  const allowed = useRef(false);
  const count = useRef(0);
  const [leave, setLeave] = useState<{ id: number; run: () => void } | null>(null);
  // A new id mounts a new pop-up, so the question always opens in front of an editor that has just reopened.
  const ask = useCallback((run: () => void) => setLeave({ id: ++count.current, run }), []);

  useEffect(() => {
    if (!dirty) return;
    allowed.current = false;
    const onUnload = (event: BeforeUnloadEvent) => { if (!allowed.current) event.preventDefault(); };
    const onClick = (event: MouseEvent) => {
      if (allowed.current || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download") || link.origin !== location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      ask(() => router.push(link.pathname + link.search + link.hash));
    };
    const navigation = (window as unknown as { navigation?: NavigationApi }).navigation;
    const onNavigate = (event: Event) => {
      const { navigationType, destination, cancelable } = event as Traversal;
      if (allowed.current || navigationType !== "traverse" || !cancelable) return;
      // Going back from a pop-up over this page only closes the pop-up; the edits here stay.
      if (onPage && document.querySelector(".cr-editor-dialog[open]")) return;
      event.preventDefault();
      ask(() => navigation?.traverseTo(destination.key));
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    navigation?.addEventListener("navigate", onNavigate);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
      navigation?.removeEventListener("navigate", onNavigate);
    };
  }, [dirty, router, ask, onPage]);

  const question = leave && (
    <ConfirmDialog
      key={leave.id}
      title={t.crDiscardTitle}
      question={t.crDiscardQuestion}
      confirmLabel={t.crDiscardConfirm}
      onCancel={() => setLeave((current) => (current?.id === leave.id ? null : current))}
      onConfirm={() => {
        allowed.current = true;
        setLeave(null);
        leave.run();
        // The page can stay open, as when a pop-up opens over it, so later edits must be asked about again.
        window.setTimeout(() => { allowed.current = false; }, 1000);
      }}
    />
  );
  return { ask, question };
}

function PageGuard({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const { dirty, lifecycle, capture } = useDirtyForms(root);
  const { question } = useLeaveQuestion(dirty, true);
  return (
    <EditorLifecycle.Provider value={lifecycle}>
      <div ref={root} className="cr-guard" {...capture}>{children}</div>
      {question}
    </EditorLifecycle.Provider>
  );
}

/** For an editor on its own page. In a pop-up the dialog already watches the forms. */
export function EditorGuard({ children }: { children: ReactNode }) {
  return useEditorLifecycle() ? children : <PageGuard>{children}</PageGuard>;
}
