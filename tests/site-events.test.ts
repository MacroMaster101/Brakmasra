import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ db: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: mocks.db }));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T,>(load: T) => load }));

import { EVENT_SETTING_KEY, parseEventSetting, resolveEventPreview } from "@/lib/site-events";
import { getActiveEvent, getEventSetting } from "@/lib/site-event-state";

function client(result: unknown) {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => result };
  return { from: vi.fn(() => query) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("site event rules", () => {
  it("accepts only a known event from a well-formed setting", () => {
    expect(parseEventSetting({ version: 1, active: "halloween" })).toBe("halloween");
    expect(parseEventSetting({ version: 1, active: null })).toBeNull();
    expect(parseEventSetting({ version: 1, active: "removed-event" })).toBeNull();
    expect(parseEventSetting({ version: 2, active: "halloween" })).toBeNull();
    expect(parseEventSetting("junk")).toBeNull();
  });

  it("never lets the local preview variable affect production", () => {
    expect(resolveEventPreview("halloween", "development")).toBe("halloween");
    expect(resolveEventPreview(" Halloween ", "development")).toBe("halloween");
    expect(resolveEventPreview("nope", "development")).toBeNull();
    expect(resolveEventPreview(undefined, "development")).toBeNull();
    expect(resolveEventPreview("halloween", "production")).toBeNull();
  });
});

describe("active event loading", () => {
  it("falls back to the normal site when the setting cannot be read", async () => {
    mocks.db.mockReturnValue(null);
    expect(await getActiveEvent()).toBeNull();
    mocks.db.mockReturnValue(client({ data: null, error: { code: "connection" } }));
    expect(await getActiveEvent()).toBeNull();
    mocks.db.mockReturnValue({ from: () => { throw new Error("down"); } });
    expect(await getActiveEvent()).toBeNull();
    mocks.db.mockReturnValue(client({ data: { value: { version: 1, active: "removed-event" } }, error: null }));
    expect(await getActiveEvent()).toBeNull();
  });

  it("returns the saved event", async () => {
    const db = client({ data: { value: { version: 1, active: "halloween" } }, error: null });
    mocks.db.mockReturnValue(db);
    expect(await getActiveEvent()).toBe("halloween");
    expect(db.from).toHaveBeenCalledWith("site_settings");
    expect(EVENT_SETTING_KEY).toBe("event:active");
  });

  it("uses the local preview without touching the database", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("BRAKMASRA_EVENT_PREVIEW", "halloween");
    expect(await getActiveEvent()).toBe("halloween");
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("gives admins the revision, and null on a load failure", async () => {
    mocks.db.mockReturnValue(client({ data: null, error: null }));
    expect(await getEventSetting()).toEqual({ active: null, revision: "" });
    mocks.db.mockReturnValue(client({ data: { value: { version: 1, active: "halloween" }, updated_at: "2026-10-31T00:00:00Z" }, error: null }));
    expect(await getEventSetting()).toEqual({ active: "halloween", revision: "2026-10-31T00:00:00Z" });
    mocks.db.mockReturnValue(client({ data: null, error: { code: "connection" } }));
    expect(await getEventSetting()).toBeNull();
    mocks.db.mockReturnValue(null);
    expect(await getEventSetting()).toBeNull();
  });
});
