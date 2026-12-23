"use client";

import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

import { useLanguage } from "@/components/language-provider";

/** The picture, with a button under it that shows another one at random. */
export function AvatarPicker({ label, disabled = false, onRandom, children }: {
  /** Read out after each change. */
  label: string;
  disabled?: boolean;
  onRandom: () => void;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <div className="avatar-picker">
      {children}
      <button type="button" onClick={onRandom} disabled={disabled}><RefreshCw aria-hidden="true" />{t.avatarRandom}</button>
      <span className="sr-only" role="status">{label}</span>
    </div>
  );
}
