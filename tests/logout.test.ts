import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ jar: new Set<string>(), signOut: vi.fn(), clearRecovery: vi.fn(), cookieError: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/features", () => ({ authEnabled: true, authDemoMode: false }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    getAll: () => [...mocks.jar].map((name) => ({ name, value: "x" })),
    delete: (name: string) => { if (mocks.cookieError) throw new Error("read only"); mocks.jar.delete(name); },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => null }));
vi.mock("@/lib/recovery-session", () => ({ clearPasswordRecovery: mocks.clearRecovery, grantPasswordRecovery: vi.fn(), hasPasswordRecovery: vi.fn() }));
vi.mock("@/lib/supabase-auth", async (load) => ({ ...(await load<object>()), createAuthClient: async () => ({ auth: { signOut: mocks.signOut } }) }));

import { logoutAction } from "@/app/auth/actions";

const outage = { error: { message: "down", status: 503 } };
beforeEach(() => {
  mocks.jar = new Set(["sb-project-auth-token.0", "sb-project-auth-token.1", "theme"]);
  mocks.cookieError = false;
  mocks.signOut.mockReset().mockResolvedValue({ error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("signs out everywhere when Supabase agrees", async () => {
  await expect(logoutAction()).rejects.toThrow("REDIRECT:/login?signedOut=1");
  expect(mocks.signOut).toHaveBeenCalledOnce();
  expect([...mocks.jar]).toEqual(["theme"]);
  expect(mocks.clearRecovery).toHaveBeenCalled();
});

it("still clears this browser, and says so, when Supabase refuses or can't be reached", async () => {
  for (const fail of [() => mocks.signOut.mockResolvedValue(outage), () => mocks.signOut.mockRejectedValue(new Error("network"))]) {
    mocks.jar.add("sb-project-auth-token.0");
    fail();
    await expect(logoutAction()).rejects.toThrow("REDIRECT:/login?signedOut=here");
    expect([...mocks.jar]).toEqual(["theme"]);
  }
  expect(mocks.signOut).toHaveBeenLastCalledWith({ scope: "local" });
});

it("never claims success when the cookies stay", async () => {
  mocks.cookieError = true;
  await expect(logoutAction()).rejects.toThrow("REDIRECT:/login?signedOut=failed");
});
