import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ set: vi.fn(), fetch: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => null }));
vi.mock("@/lib/features", () => ({ authEnabled: true, authDemoMode: false }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [], set: mocks.set, delete: vi.fn() }),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/auth", async (load) => ({
  ...(await load<object>()),
  getAuthEnvironment: () => ({ url: "http://supabase.test", publishableKey: "test-key" }),
}));

import { forgotPasswordAction, signupAction } from "@/app/auth/actions";
import { createAuthClient } from "@/lib/supabase-auth";

const idle = { status: "idle" as const, message: "" };

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

beforeEach(() => {
  mocks.set.mockReset();
  mocks.fetch.mockReset().mockImplementation(async () => Response.json({ id: "member-one", email: "member@example.com", identities: [] }));
  vi.stubGlobal("fetch", mocks.fetch);
});

// A cookie change makes Next.js refresh the page behind the code step. In a tab opened
// before a new release that refresh is a full reload, which empties the form.
describe("asking for an emailed code", () => {
  it("changes no cookie on sign-up", async () => {
    const password = `Aa1!${crypto.randomUUID()}`;
    const result = await signupAction(idle, form({
      displayName: "Real Member", email: "member@example.com", phone: "", phoneCountry: "LK", password, confirmPassword: password,
    }));
    expect(result.status).toBe("success");
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("changes no cookie on password reset", async () => {
    const result = await forgotPasswordAction(idle, form({ email: "member@example.com" }));
    expect(result.status).toBe("success");
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("still keeps the link secret that Google sign-in needs", async () => {
    const supabase = await createAuthClient();
    await supabase.auth.signInWithOAuth({ provider: "google", options: { skipBrowserRedirect: true } });
    expect(mocks.set.mock.calls.some(([name]) => String(name).endsWith("-code-verifier"))).toBe(true);
  });
});
