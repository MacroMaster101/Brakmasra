import "server-only";
import { cache } from "react";
import { EVENT_SETTING_KEY, parseEventSetting, resolveEventPreview, type SiteEventId } from "@/lib/site-events";
import { getSupabaseServerClient } from "@/lib/supabase";

export type EventSetting = { active: SiteEventId | null; revision: string };

/** Admin view of the setting. Null is a load failure; an empty revision means no row exists yet. */
export async function getEventSetting(): Promise<EventSetting | null> {
  const db = getSupabaseServerClient();
  if (!db) return null;
  try {
    const { data, error } = await db.from("site_settings").select("value, updated_at").eq("key", EVENT_SETTING_KEY).maybeSingle();
    if (error) return null;
    return { active: parseEventSetting(data?.value), revision: data?.updated_at ?? "" };
  } catch { return null; }
}

/** The event visitors see. Any failure shows the normal site rather than an error. */
export const getActiveEvent = cache(async (): Promise<SiteEventId | null> => {
  const preview = resolveEventPreview(process.env.BRAKMASRA_EVENT_PREVIEW, process.env.NODE_ENV);
  if (preview) return preview;
  return (await getEventSetting())?.active ?? null;
});
