"use client";

import { createContext, useContext } from "react";

/** Lets a form tell the editor around it that a save started or finished. */
export const EditorLifecycle = createContext<{ start: () => void; finish: (saved: boolean, form?: string) => void } | null>(null);
export const useEditorLifecycle = () => useContext(EditorLifecycle);

const identities = new WeakMap<HTMLFormElement, string>();
let nextIdentity = 0;
export function formIdentity(form: HTMLFormElement) {
  if (!identities.has(form)) identities.set(form, String(++nextIdentity));
  return identities.get(form)!;
}
export function editorChanged(node: HTMLElement) { node.dispatchEvent(new Event("cr-section-dirty", { bubbles: true })); }
export function editorReset(form: HTMLFormElement) { form.dispatchEvent(new Event("cr-section-reset", { bubbles: true })); }
