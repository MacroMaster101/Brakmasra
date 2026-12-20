"use server";
import { revalidatePath } from "next/cache";
import { audited, controlRoomLimit, refused, viewerWith } from "@/app/admin/action-helpers";
import type { ControlRoomActionState } from "@/app/admin/actions";
import { formText } from "@/lib/account-validation";
import { revisionSchema } from "@/lib/content-validation";
import { authDemoMode } from "@/lib/features";
import { EVENT_SETTING_KEY, parseEventSetting, siteEventIdSchema } from "@/lib/site-events";
import { getSupabaseServerClient } from "@/lib/supabase";

const notChanged: ControlRoomActionState = { status: "error", message: "The event could not be changed. Please try again." };
const staleMessage = "Someone changed this event. Reload before switching so their change is kept.";

export async function setActiveEventAction(_state: ControlRoomActionState, form: FormData): Promise<ControlRoomActionState> {
  const viewer = await viewerWith("manage_content");
  if (!viewer) return { status: "error", message: "This action is not available." };
  if (authDemoMode) return { status: "error", message: "Preview mode. Changes are not saved." };
  const requested = formText(form.get("event"));
  const event = requested ? siteEventIdSchema.safeParse(requested) : null;
  const revision = revisionSchema.safeParse(formText(form.get("revision")));
  if ((event && !event.success) || !revision.success) return { status: "error", message: "Check the form and try again." };
  const attempt = await controlRoomLimit("event-set", 20, 10 * 60_000, viewer.id);
  if (!attempt.allowed) return { status: "error", message: "Too many attempts. Wait a few minutes and try again." };
  const db = getSupabaseServerClient();
  if (!db) return { status: "error", message: "Control Room data is not connected yet." };
  const active = event?.data ?? null;
  try {
    const current = await db.from("site_settings").select("value, updated_at").eq("key", EVENT_SETTING_KEY).maybeSingle();
    if (current.error) throw new Error();
    if ((current.data?.updated_at ?? "") !== revision.data) return { status: "error", message: staleMessage };
    const previous = parseEventSetting(current.data?.value);
    // Compare-and-swap guards two admins switching at once, as website content does.
    const value = { version: 1, active };
    const timestamp = new Date().toISOString();
    const result = await audited<ControlRoomActionState>(viewer, active ? "event.activate" : "event.deactivate", "event", active ?? previous ?? "none", {}, async () => {
    const saved = revision.data
      ? await db.from("site_settings").update({ value, updated_at: timestamp }).eq("key", EVENT_SETTING_KEY).eq("updated_at", revision.data).select("key").maybeSingle()
      : await db.from("site_settings").insert({ key: EVENT_SETTING_KEY, value, updated_at: timestamp }).select("key").single();
    if (saved.error?.code === "23505" || (!saved.error && !saved.data)) return { status: "error", message: staleMessage };
    if (saved.error) return refused(saved.error, notChanged);
    return { status: "success", message: active ? "Event is live on the website." : "Event ended. The website is back to normal." };
    });
    if (result.status === "success") revalidatePath("/", "layout");
    return result;
  } catch { return notChanged; }
}
