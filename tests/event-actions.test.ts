import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ viewer: vi.fn(), limit: vi.fn(), db: vi.fn(), audit: vi.fn(), demo: false, revalidate: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/app/admin/action-helpers", async () => ({ viewerWith: mocks.viewer, controlRoomLimit: mocks.limit, ...(await import("./audited-mock")).auditedMock(mocks.audit) }));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: mocks.db }));
vi.mock("@/lib/features", () => ({ get authDemoMode() { return mocks.demo; } }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));

import { setActiveEventAction } from "@/app/admin/event-actions";

type Row = { key: string; value: { version: number; active: string | null }; updated_at: string };
let row: Row | null;
let writeFails = false;
function db() {
  return { from: vi.fn(() => {
    let operation = "read"; let payload: Row; const filters: Record<string, string> = {};
    const query = {
      select: () => query,
      eq: (key: string, value: string) => { filters[key] = value; return query; },
      insert: (value: Row) => { operation = "insert"; payload = value; return query; },
      update: (value: Row) => { operation = "update"; payload = value; return query; },
      maybeSingle: async () => {
        if (operation === "read") return { data: row, error: null };
        if (writeFails) return { data: null, error: { code: "connection" } };
        if (filters.updated_at !== row?.updated_at) return { data: null, error: null };
        row = { ...row!, ...payload }; return { data: { key: row.key }, error: null };
      },
      single: async () => {
        if (operation !== "insert") throw new Error("unexpected");
        if (row) return { data: null, error: { code: "23505" } };
        if (writeFails) return { data: null, error: { code: "connection" } };
        row = payload; return { data: { key: row.key }, error: null };
      },
    };
    return query;
  }) };
}
const idle = { status: "idle" as const, message: "" };
function form(event: string, revision = "") {
  const data = new FormData(); data.set("event", event); data.set("revision", revision); return data;
}

beforeEach(() => {
  vi.clearAllMocks(); row = null; writeFails = false; mocks.demo = false;
  mocks.viewer.mockResolvedValue({ id: "owner", email: "owner@example.test", role: "owner" });
  mocks.limit.mockResolvedValue({ allowed: true }); mocks.db.mockReturnValue(db());
});

describe("site event action", () => {
  it("rejects people without content access before touching the database", async () => {
    mocks.viewer.mockResolvedValue(null);
    expect((await setActiveEventAction(idle, form("halloween"))).status).toBe("error");
    expect(mocks.viewer).toHaveBeenCalledWith("manage_content");
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("does not write in demo mode, for an unknown event, or over the rate limit", async () => {
    mocks.demo = true;
    expect((await setActiveEventAction(idle, form("halloween"))).status).toBe("error");
    mocks.demo = false;
    expect((await setActiveEventAction(idle, form("easter"))).status).toBe("error");
    mocks.limit.mockResolvedValue({ allowed: false });
    expect((await setActiveEventAction(idle, form("halloween"))).status).toBe("error");
    expect(mocks.db).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("turns an event on, records it, and refreshes the whole site", async () => {
    expect((await setActiveEventAction(idle, form("halloween"))).status).toBe("success");
    expect(row).toMatchObject({ key: "event:active", value: { version: 1, active: "halloween" } });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ id: "owner" }), "event.activate", "event", "halloween");
    expect(mocks.revalidate).toHaveBeenCalledWith("/", "layout");
  });

  it("turns an event off and records which one ended", async () => {
    row = { key: "event:active", value: { version: 1, active: "halloween" }, updated_at: "2026-10-31T01:00:00.000Z" };
    expect((await setActiveEventAction(idle, form("", "2026-10-31T01:00:00.000Z"))).status).toBe("success");
    expect(row?.value.active).toBeNull();
    expect(mocks.audit).toHaveBeenCalledWith(expect.anything(), "event.deactivate", "event", "halloween");
  });

  it("keeps another admin's change when the page is out of date", async () => {
    row = { key: "event:active", value: { version: 1, active: "halloween" }, updated_at: "2026-10-31T02:00:00.000Z" };
    const result = await setActiveEventAction(idle, form("", "2026-10-31T01:00:00.000Z"));
    expect(result.status).toBe("error");
    expect(result.message).toContain("Someone changed");
    expect(row.value.active).toBe("halloween");
    expect(mocks.audit).not.toHaveBeenCalled();
    expect((await setActiveEventAction(idle, form("halloween"))).message).toContain("Someone changed");
  });

  it("reports a failed save without refreshing the site", async () => {
    writeFails = true;
    expect((await setActiveEventAction(idle, form("halloween"))).status).toBe("error");
    expect(mocks.revalidate).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
