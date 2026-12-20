import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn(), getClaims: vi.fn(), grant: vi.fn(), signOut: vi.fn(), adminUpdate: vi.fn(), signInWithPassword: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => ({ auth: { admin: { updateUserById: mocks.adminUpdate } } }) }));
vi.mock("@/lib/features", () => ({ authEnabled: true, authDemoMode: false }));
vi.mock("@/lib/supabase-auth", () => ({ createAuthClient: async () => ({ auth: mocks }) }));
vi.mock("@/lib/recovery-session", () => ({ grantPasswordRecovery: mocks.grant }));
import { GET } from "@/app/auth/confirm/route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
  mocks.verifyOtp.mockResolvedValue({ data: { user: { id: "member", email: "new@example.com" } }, error: null });
  mocks.signInWithPassword.mockResolvedValue({ error: null });
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.adminUpdate.mockResolvedValue({ error: null });
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "member", session_id: "recovery-session" } } });
  mocks.grant.mockResolvedValue(true);
});

describe("auth confirmation callback", () => {
  it("preserves a safe destination's query and fragment without leaking callback tokens", async () => {
    const response = await GET(new NextRequest("https://store.example/auth/confirm?code=test-code&next=%2Faccount%3Fwelcome%3D1%23profile"));
    expect(response.headers.get("location")).toBe("https://store.example/account?welcome=1#profile");
  });
  it("rejects external redirect destinations", async () => {
    const response = await GET(new NextRequest("https://store.example/auth/confirm?code=test-code&next=https://evil.example"));
    expect(response.headers.get("location")).toBe("https://store.example/");
  });
  it("does not trust recovery flags attached to an OAuth callback", async () => {
    await GET(new NextRequest("https://store.example/auth/confirm?code=test-code&token_hash=fake&type=recovery"));
    expect(mocks.grant).not.toHaveBeenCalled();
  });
  it("grants recovery after a verified recovery token", async () => {
    await GET(new NextRequest("https://store.example/auth/confirm?token_hash=test-hash&type=recovery&next=/reset-password"));
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ token_hash: "test-hash", type: "recovery" });
    expect(mocks.grant).toHaveBeenCalledOnce();
  });
  it.each(["email", "signup", "magiclink"])("never confirms a new account from a %s link", async (type) => {
    const response = await GET(new NextRequest(`https://store.example/auth/confirm?token_hash=test-hash&type=${type}&next=/`));
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe("https://store.example/login?notice=confirmation-failed");
  });
  describe("invite links", () => {
    const accept = () => GET(new NextRequest("https://store.example/auth/confirm?token_hash=test-hash&type=invite&next=/account"));

    it("replace any password set earlier, end other sessions, and ask for a new password", async () => {
      const response = await accept();
      expect(mocks.adminUpdate).toHaveBeenCalledWith("member", { password: expect.stringMatching(/^.{40,72}$/) });
      // The change also ended this session, so it must be opened again.
      expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: "new@example.com", ...mocks.adminUpdate.mock.calls[0][1] });
      expect(mocks.signOut.mock.calls).toEqual([[{ scope: "others" }]]);
      expect(mocks.grant).toHaveBeenCalledOnce();
      expect(response.headers.get("location")).toBe("https://store.example/reset-password");
    });

    it.each([
      ["the old password can't be replaced", () => mocks.adminUpdate.mockResolvedValue({ error: { code: "x" } })],
      ["the session can't be opened again", () => mocks.signInWithPassword.mockResolvedValue({ error: { code: "x" } })],
      ["other sessions can't be ended", () => mocks.signOut.mockImplementation(async ({ scope }) => ({ error: scope === "others" ? { code: "x" } : null }))],
      ["the new password page can't be opened", () => mocks.grant.mockResolvedValue(false)],
    ])("sign out everywhere when %s", async (_name, fail) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      fail();
      expect((await accept()).headers.get("location")).toBe("https://store.example/login?notice=confirmation-failed");
      expect(mocks.signOut).toHaveBeenLastCalledWith({ scope: "global" });
    });

    it("change nothing when the link is invalid", async () => {
      mocks.verifyOtp.mockResolvedValue({ data: { user: null }, error: { code: "otp_expired" } });
      expect((await accept()).headers.get("location")).toContain("confirmation-failed");
      expect(mocks.adminUpdate).not.toHaveBeenCalled();
    });
  });
  it("handles provider outages with a clean failure redirect", async () => {
    mocks.exchangeCodeForSession.mockRejectedValue(new Error("private provider detail"));
    const response = await GET(new NextRequest("https://store.example/auth/confirm?code=test-code&next=/account?private=1"));
    expect(response.headers.get("location")).toBe("https://store.example/login?notice=confirmation-failed");
  });
});
