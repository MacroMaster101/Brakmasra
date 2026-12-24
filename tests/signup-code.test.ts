import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signUp: vi.fn(), verifyOtp: vi.fn(), updateUser: vi.fn(), getClaims: vi.fn(), signOut: vi.fn(), grant: vi.fn(), rateLimit: vi.fn(), adminUpdate: vi.fn(), signInWithPassword: vi.fn(), sendEmail: vi.fn(),
  later: [] as (() => unknown)[],
}));
vi.mock("next/server", () => ({ after: (work: () => unknown) => { mocks.later.push(work); } }));
vi.mock("@/lib/send-email", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => ({ auth: { admin: { updateUserById: mocks.adminUpdate } } }) }));
vi.mock("@/lib/features", () => ({ authEnabled: true, authDemoMode: false }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit }));
vi.mock("@/lib/supabase-auth", () => ({ createAuthClient: async () => ({ auth: mocks }) }));
vi.mock("@/lib/recovery-session", () => ({
  grantPasswordRecovery: mocks.grant, hasPasswordRecovery: vi.fn(), clearPasswordRecovery: vi.fn(),
}));

import { signupAction, verifySignupCodeAction } from "@/app/auth/actions";

const idle = { status: "idle" as const, message: "" };
const claims = { sub: "member-one", session_id: "session-one" };
const password = "Their-own-pass-1!";

function signupForm(extra: Record<string, string> = {}) {
  const form = new FormData();
  const fields = { displayName: "Real Member", email: "member@example.com", phone: "", phoneCountry: "LK", password, confirmPassword: password, ...extra };
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}
const codeForm = (extra: Record<string, string> = {}) => signupForm({ token: "123456", ...extra });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.later.length = 0;
  mocks.signUp.mockResolvedValue({ data: { session: null }, error: null });
  mocks.verifyOtp.mockResolvedValue({ data: { user: { id: "member-one", email: "member@example.com" } }, error: null });
  mocks.signInWithPassword.mockResolvedValue({ error: null });
  mocks.adminUpdate.mockResolvedValue({ error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.updateUser.mockResolvedValue({ error: null });
  mocks.getClaims.mockResolvedValue({ data: { claims } });
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.grant.mockResolvedValue(true);
  mocks.rateLimit.mockResolvedValue({ allowed: true });
});

describe("sign-up with an address that already has an account", () => {
  const taken = { data: { session: null, user: { id: "hidden", identities: [] } }, error: null };
  const refused = { data: { session: null, user: null }, error: { code: "user_already_exists", status: 422 } };
  const runLater = () => Promise.all(mocks.later.map((work) => work()));

  it.each([["a stand-in user", taken], ["an error", refused]])("emails the owner how to sign in, only after the usual reply, when Supabase answers with %s", async (_, answer) => {
    const fresh = await signupAction(idle, signupForm());
    expect(mocks.later).toHaveLength(0);
    mocks.signUp.mockResolvedValue(answer);
    const reply = await signupAction(idle, signupForm());
    expect({ ...reply, sentAt: 0 }).toEqual({ ...fresh, sentAt: 0 });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    await runLater();
    expect(mocks.sendEmail).toHaveBeenCalledOnce();
    expect(mocks.sendEmail.mock.lastCall![0]).toMatchObject({ to: "member@example.com", text: expect.stringContaining("/login") });
  });

  it("stops emailing an address that was tried too often", async () => {
    mocks.signUp.mockResolvedValue(taken);
    await signupAction(idle, signupForm());
    mocks.rateLimit.mockResolvedValue({ allowed: false });
    await runLater();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("sends nothing to a new address", async () => {
    mocks.signUp.mockResolvedValue({ data: { session: null, user: { id: "new", identities: [{}] } }, error: null });
    await signupAction(idle, signupForm());
    expect(mocks.later).toHaveLength(0);
  });

  it("logs a code that Supabase could not send, without the address", async () => {
    mocks.signUp.mockResolvedValue({ data: {}, error: { code: "unexpected_failure", status: 500 } });
    expect((await signupAction(idle, signupForm())).status).toBe("success");
    const log = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(log).toContain("signup_code_failed");
    expect(log).not.toContain("member@example.com");
  });
});

describe("sign-up code", () => {
  it("opens the code step with the same reply whether or not the address is taken", async () => {
    const fresh = await signupAction(idle, signupForm());
    mocks.signUp.mockResolvedValue({ data: {}, error: { code: "user_already_exists", status: 422 } });
    const taken = await signupAction(idle, signupForm());
    expect(fresh).toMatchObject({ status: "success", email: "member@example.com", sentAt: expect.any(Number) });
    expect({ ...taken, sentAt: 0 }).toEqual({ ...fresh, sentAt: 0 });
  });

  it("replaces any earlier password with the one typed by whoever has the code", async () => {
    await expect(verifySignupCodeAction(idle, codeForm())).rejects.toThrow("REDIRECT:/");
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ email: "member@example.com", token: "123456", type: "signup" });
    expect(mocks.updateUser).toHaveBeenNthCalledWith(1, { password });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "others" });
    expect(mocks.updateUser).toHaveBeenNthCalledWith(2, { data: { display_name: "Real Member", phone: null, phone_country: null } });
  });

  it("accepts the usual case where the password is already theirs", async () => {
    mocks.updateUser.mockResolvedValueOnce({ error: { code: "same_password" } });
    await expect(verifySignupCodeAction(idle, codeForm())).rejects.toThrow("REDIRECT:/");
    expect(mocks.grant).not.toHaveBeenCalled();
  });

  it("makes the member choose a password when theirs could not be saved", async () => {
    mocks.updateUser.mockResolvedValueOnce({ error: { code: "unexpected_failure" } });
    await expect(verifySignupCodeAction(idle, codeForm())).rejects.toThrow("REDIRECT:/reset-password");
    expect(mocks.grant).toHaveBeenCalledWith(claims);
    // Nobody who knew an earlier password can use it meanwhile.
    const [id, { password: locked }] = mocks.adminUpdate.mock.calls[0];
    expect(id).toBe("member-one");
    expect(locked).not.toBe(password);
    expect(locked.length).toBeGreaterThan(30);
  });

  it("never stores the password typed before the inbox is proven", async () => {
    await signupAction(idle, signupForm());
    expect(mocks.signUp.mock.calls[0][0].password).not.toBe(password);
    await signupAction(idle, signupForm());
    expect(mocks.signUp.mock.calls[1][0].password).not.toBe(mocks.signUp.mock.calls[0][0].password);
  });

  it.each([
    ["the password could not be locked", () => mocks.adminUpdate.mockResolvedValue({ error: { code: "x" } })],
    ["the reset could not be granted", () => mocks.grant.mockResolvedValue(false)],
    ["the session could not be read", () => mocks.getClaims.mockRejectedValue(new Error("offline"))],
  ])("signs out everywhere when the password was not saved and %s", async (_name, fail) => {
    mocks.updateUser.mockRejectedValueOnce(new Error("offline"));
    fail();
    expect(await verifySignupCodeAction(idle, codeForm())).toMatchObject({ status: "error", message: expect.stringContaining("Reset it") });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("does not leave the member signed in while other sessions may still be open", async () => {
    mocks.signOut.mockImplementation(async ({ scope }) => ({ error: scope === "others" ? { code: "x" } : null }));
    expect((await verifySignupCodeAction(idle, codeForm())).message).toContain("Sign in with your new password");
    expect(mocks.signOut.mock.calls.map(([{ scope }]) => scope)).toEqual(["others", "others", "global"]);
  });

  it("sends the member to their account when the name could not be saved", async () => {
    mocks.updateUser.mockResolvedValueOnce({ error: null }).mockResolvedValue({ error: { code: "x" } });
    await expect(verifySignupCodeAction(idle, codeForm())).rejects.toThrow("REDIRECT:/account");
  });

  it("changes nothing after a wrong code", async () => {
    mocks.verifyOtp.mockResolvedValue({ data: {}, error: { code: "otp_expired", status: 403 } });
    expect((await verifySignupCodeAction(idle, codeForm())).status).toBe("error");
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it.each([["a missing code", { token: "" }], ["a weak password", { password: "password", confirmPassword: "password" }]])("rejects %s before checking", async (_name, extra) => {
    expect((await verifySignupCodeAction(idle, codeForm(extra))).status).toBe("error");
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
  });

  it("stops guessing when the limit is reached", async () => {
    mocks.rateLimit.mockResolvedValue({ allowed: false });
    expect((await verifySignupCodeAction(idle, codeForm())).status).toBe("error");
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
  });
});
