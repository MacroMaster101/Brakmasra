import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, parseLanguage } from "@/lib/i18n";
import { pageMetadata } from "@/lib/seo";

/** Page title and description in the visitor's language. Search engines send no cookie, so they get English. */
export async function localizedMetadata(english: Parameters<typeof pageMetadata>[0], sinhala: { title?: string; description: string }): Promise<Metadata> {
  const lang = parseLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);
  return pageMetadata(lang === "si" ? { ...english, ...sinhala } : english);
}
