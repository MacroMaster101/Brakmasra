import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), send: vi.fn(), used: new Map<string, number>(), down: false }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({
  get: (name: string) => (mocks.jar.get(name) ? { value: mocks.jar.get(name) } : undefined),
  set: (name: string, value: string) => void mocks.jar.set(name, value),
}) }));
vi.mock("@/lib/send-email", () => ({ sendEmail: mocks.send }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async (key: string, limit: number, _window: number, options?: { whenUnavailable?: string }) => {
  if (mocks.down) return { allowed: options?.whenUnavailable !== "deny" };
  mocks.used.set(key, (mocks.used.get(key) ?? 0) + 1);
  return { allowed: mocks.used.get(key)! <= limit };
} }));

import { consumeDeletionCode, sendDeletionCode } from "@/lib/deletion-challenge";
import { createDeletionProof, DELETION_CODE_TTL_SECONDS, isDeletionCodeValid } from "@/lib/deletion-code";

const secret = "a-test-signing-secret-of-32-characters!";
const member = { id: "member-one", email: "member@example.com" };
const sentCode = () => /\b\d{6}\b/.exec(mocks.send.mock.lastCall![0].text)![0];

beforeEach(() => {
  mocks.jar.clear(); mocks.used.clear(); mocks.down = false;
  mocks.send.mockReset().mockResolvedValue(true);
  vi.stubEnv("RECOVERY_SIGNING_SECRET", secret);
});

describe("deletion code proof", () => {
  it("fits one account, one address, one code and ten minutes", () => {
    const now = Date.now();
    const proof = createDeletionProof(member, "123456", secret, now)!;
    expect(proof).not.toContain("123456");
    expect(isDeletionCodeValid(proof, { ...member, email: "MEMBER@example.com" }, "123456", secret, now)).toBe(true);
    expect(isDeletionCodeValid(proof, member, "123457", secret, now)).toBe(false);
    expect(isDeletionCodeValid(proof, { ...member, id: "member-two" }, "123456", secret, now)).toBe(false);
    expect(isDeletionCodeValid(proof, { ...member, email: "moved@example.com" }, "123456", secret, now)).toBe(false);
    expect(isDeletionCodeValid(proof, member, "123456", `${secret}x`, now)).toBe(false);
    expect(isDeletionCodeValid(proof, member, "123456", secret, now + DELETION_CODE_TTL_SECONDS * 1000)).toBe(false);
    for (const broken of [undefined, "", "nonsense", `${proof}x`]) expect(isDeletionCodeValid(broken, member, "123456", secret, now)).toBe(false);
    expect(createDeletionProof(member, "123456", "short", now)).toBeNull();
  });
});

describe("deletion code", () => {
  it("is emailed to the account and works once, even if its cookie is put back", async () => {
    expect(await sendDeletionCode(member)).toBe("sent");
    expect(mocks.send.mock.lastCall![0].to).toBe(member.email);
    const kept = new Map(mocks.jar);
    expect(await consumeDeletionCode(member, sentCode())).toBe("ok");
    for (const [name, value] of kept) mocks.jar.set(name, value);
    expect(await consumeDeletionCode(member, sentCode())).toBe("wrong");
  });

  it("does not work for another account, and guesses run out", async () => {
    await sendDeletionCode(member);
    expect(await consumeDeletionCode({ id: "member-two", email: "two@example.com" }, sentCode())).toBe("wrong");
    const wrong = sentCode() === "000000" ? "000001" : "000000";
    for (let guess = 0; guess < 5; guess += 1) expect(await consumeDeletionCode(member, wrong)).toBe("wrong");
    expect(await consumeDeletionCode(member, sentCode())).toBe("limited");
  });

  it("stays closed without a secret, a sent email or a guess counter", async () => {
    vi.stubEnv("RECOVERY_SIGNING_SECRET", "");
    expect(await sendDeletionCode(member)).toBe("unavailable");
    expect(mocks.send).not.toHaveBeenCalled();
    vi.stubEnv("RECOVERY_SIGNING_SECRET", secret);
    mocks.send.mockResolvedValueOnce(false);
    expect(await sendDeletionCode(member)).toBe("unavailable");
    expect(mocks.jar.size).toBe(0);
    await sendDeletionCode(member);
    mocks.down = true;
    expect(await consumeDeletionCode(member, sentCode())).toBe("limited");
  });
});
