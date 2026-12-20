"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { RotateCcw } from "lucide-react";

import { useLanguage } from "@/components/language-provider";

/** Shown when the products could not be read. An empty shop or a "not found" page would be wrong. */
export function CatalogUnavailable() {
  const { t } = useLanguage();
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  return (
    <div className="empty-state" role="alert">
      <h1>{t.shopUnavailableTitle}</h1>
      <p>{t.shopUnavailableDesc}</p>
      <button className="button button-primary" type="button" disabled={retrying} onClick={() => startRetry(() => router.refresh())}>
        <RotateCcw aria-hidden="true" />
        {t.errorRetry}
      </button>
      <Link className="button button-secondary" href="/">{t.notFoundHome}</Link>
    </div>
  );
}
