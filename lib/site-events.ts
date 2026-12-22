import { z } from "zod";

// Client-safe event rules, shared by the layout, the Control Room, and the tests.
// A new event is one entry here plus one token block in app/storefront-events.css.

export const SITE_EVENTS = [
  { id: "halloween", labelKey: "crEventHalloween", descriptionKey: "crEventHalloweenDesc", bannerKey: "eventHalloweenBanner", music: "/audio/halloween-theme.mp3", themeColor: "#0e0a12", lightThemeColor: null },
  { id: "christmas", labelKey: "crEventChristmas", descriptionKey: "crEventChristmasDesc", bannerKey: "eventChristmasBanner", music: "/audio/christmas-theme.mp3", themeColor: "#111112", lightThemeColor: "#fafafa" },
] as const;
export type SiteEventId = (typeof SITE_EVENTS)[number]["id"];

/** An event without light colours always shows dark. The others follow the visitor's own theme. */
export function isDarkOnlyEvent(event: SiteEventId | null) {
  return SITE_EVENTS.some(({ id, lightThemeColor }) => id === event && !lightThemeColor);
}

export const MUSIC_TRACK = "/audio/site-theme.mp3";

export const MUSIC_VOLUME = 0.25;

/** The visitor's saved volume from 0 to 1, or the quiet default. */
export function musicVolume(saved: string | null): number {
  const value = saved ? Number(saved) : NaN;
  return value >= 0 && value <= 1 ? value : MUSIC_VOLUME;
}

export function musicTrack(event: SiteEventId | null): string {
  return SITE_EVENTS.find(({ id }) => id === event)?.music ?? MUSIC_TRACK;
}

/** What the saved answer means on arrival: a first-time visitor has none, so they are asked. */
export function musicPlan(saved: string | null): "ask" | "play" | "silent" {
  return saved === "off" ? "silent" : saved === "on" ? "play" : "ask";
}

export const EVENT_SETTING_KEY = "event:active";

export const siteEventIdSchema = z.enum(SITE_EVENTS.map(({ id }) => id) as [SiteEventId, ...SiteEventId[]]);
const eventSettingSchema = z.object({ version: z.literal(1), active: siteEventIdSchema.nullable() });

/** A malformed setting, or an event since removed from the list, means no event. */
export function parseEventSetting(value: unknown): SiteEventId | null {
  const setting = eventSettingSchema.safeParse(value);
  return setting.success ? setting.data.active : null;
}

/** Shows an event locally without a database. This never activates in a production build. */
export function resolveEventPreview(value: string | undefined, nodeEnv: string | undefined): SiteEventId | null {
  if (nodeEnv === "production") return null;
  const event = siteEventIdSchema.safeParse(value?.trim().toLowerCase());
  return event.success ? event.data : null;
}
