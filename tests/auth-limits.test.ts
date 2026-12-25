import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ signInWithPassword: vi.fn(), verifyOtp: vi.fn(), resetPasswordForEmail: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/features", () => ({ authEnabled: true, authDemoMode: false }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ allowed: true, remaining: 1 }) }));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => null }));
vi.mock("@/lib/supabase-auth", () => ({ createAuthClient: async () => ({ auth }), clearAuthCookies: vi.fn() }));
vi.mock("@/lib/recovery-session", () => ({ grantPasswordRecovery: vi.fn(), hasPasswordRecovery: vi.fn(), clearPasswordRecovery: vi.fn() }));

import { forgotPasswordAction, loginAction, verifyResetCodeAction, verifySignupCodeAction } from "@/app/auth/actions";

const idle = { status: "idle" as const, message: "" };
const busy = { data: {}, error: { code: "over_request_rate_limit", status: 429 } };
const emailLimit = { data: {}, error: { code: "over_email_send_rate_limit", status: 429 } };
const password = `Aa1!${crypto.randomUUID()}`;

function form() {
  const data = new FormData();
  const fields = { displayName: "Member", email: "member@example.com", phone: "", phoneCountry: "LK", password, confirmPassword: password, token: "123456" };
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// Supabase counts requests per IP address, and every visitor's request comes from this server.
describe("when Supabase says there are too many requests", () => {
  it.each([
    ["sign-in", loginAction, auth.signInWithPassword],
    ["the sign-up code", verifySignupCodeAction, auth.verifyOtp],
    ["the reset code", verifyResetCodeAction, auth.verifyOtp],
  ])("%s asks to wait instead of calling the password or code wrong", async (_, action, call) => {
    call.mockResolvedValue(busy);
    expect(await action(idle, form())).toEqual({ status: "error", message: "Too many attempts. Wait a few minutes and try again." });
  });

  it("password reset asks to wait, because no account was looked up", async () => {
    auth.resetPasswordForEmail.mockResolvedValue(busy);
    expect(await forgotPasswordAction(idle, form())).toEqual({ status: "error", message: "Too many requests. Wait before trying again." });
  });

  it("password reset hides an email limit, which only members reach, but logs it without the address", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    const usual = await forgotPasswordAction(idle, form());
    auth.resetPasswordForEmail.mockResolvedValue(emailLimit);
    expect({ ...await forgotPasswordAction(idle, form()), sentAt: 0 }).toEqual({ ...usual, sentAt: 0 });
    const log = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(log).toContain("reset_code_failed");
    expect(log).not.toContain("member@example.com");
  });
});
