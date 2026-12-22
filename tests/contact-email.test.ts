import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ insert: vi.fn(), tasks: [] as (() => unknown)[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => unknown) => { mocks.tasks.push(task); },
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => ({ from: () => ({ insert: mocks.insert }) }) }));

import { POST } from "@/app/api/contact/route";
import { sendContactAlert } from "@/lib/contact-email";

const alert = { name: "Nimal\r\nPerera", email: "nimal@example.com", topic: "Order support" as const, message: "Where is <b>my order</b>?" };
const ready = { EMAIL_PROVIDER_API_KEY: "test-key", EMAIL_FROM: "BRAKMASRA Website <website@brakmasra.com>" } as unknown as NodeJS.ProcessEnv;
const fetchMock = vi.fn();
let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.tasks.length = 0;
  mocks.insert.mockReset().mockResolvedValue({ error: null });
  fetchMock.mockReset().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  errors.mockRestore();
});

function submit(body: Record<string, unknown> = {}) {
  return POST(new NextRequest("https://store.example/api/contact", {
    method: "POST",
    headers: { host: "store.example", origin: "https://store.example", "content-type": "application/json" },
    body: JSON.stringify({ ...alert, name: "Nimal", consent: "true", website: "", ...body }),
  }));
}

describe("contact alert email", () => {
  it("stays off until both settings exist", async () => {
    for (const missing of ["EMAIL_PROVIDER_API_KEY", "EMAIL_FROM"]) {
      expect(await sendContactAlert(alert, { ...ready, [missing]: " " })).toBe(false);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("writes to the support inbox as plain text and replies go to the customer", async () => {
    expect(await sendContactAlert(alert, ready)).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer test-key");
    expect(body).toMatchObject({ to: ["support@brakmasra.com"], reply_to: "nimal@example.com", subject: "Order support from Nimal Perera" });
    expect(body.text).toContain(alert.message);
    expect(body).not.toHaveProperty("html");
  });

  it("logs a failure without the customer's details or the key", async () => {
    fetchMock.mockResolvedValueOnce(new Response("nimal@example.com", { status: 403 })).mockRejectedValueOnce(new Error("nimal@example.com test-key"));
    expect(await sendContactAlert(alert, ready)).toBe(false);
    expect(await sendContactAlert(alert, ready)).toBe(false);
    expect(errors).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(errors.mock.calls)).not.toMatch(/nimal|test-key/i);
  });
});

describe("contact form route", () => {
  it("saves the message, answers, then sends the alert", async () => {
    vi.stubEnv("EMAIL_PROVIDER_API_KEY", "test-key");
    vi.stubEnv("EMAIL_FROM", "website@brakmasra.com");
    expect((await submit()).status).toBe(201);
    expect(mocks.insert).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
    await Promise.all(mocks.tasks.map((task) => task()));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("sends nothing when the message was invalid or not saved", async () => {
    expect((await submit({ website: "spam.example" })).status).toBe(400);
    mocks.insert.mockResolvedValueOnce({ error: { message: "down" } });
    expect((await submit()).status).toBe(503);
    expect(mocks.tasks).toHaveLength(0);
  });
});
