import { afterAll, beforeEach, expect, it, vi } from "vitest";

import { anonymous, cleanUsers, service, sql } from "./setup";
import { requireNewPassword } from "@/lib/new-password";

const grant = vi.hoisted(() => vi.fn());
vi.mock("@/lib/recovery-session", () => ({ grantPasswordRecovery: grant }));

beforeEach(() => { grant.mockReset().mockResolvedValue(true); });
afterAll(async () => { await cleanUsers(); await sql.end(); });

/** An account whose password was chosen by someone else, opened by the real owner of the inbox. */
async function plantedAccount() {
  const email = `db-test-${crypto.randomUUID()}@example.com`;
  const planted = `Planted-${crypto.randomUUID()}!`;
  const { data } = await service.auth.admin.createUser({ email, password: planted, email_confirm: true });
  const attacker = anonymous();
  const owner = anonymous();
  for (const client of [attacker, owner]) expect((await client.auth.signInWithPassword({ email, password: planted })).error).toBeNull();
  return { attacker, owner, email, planted, user: data.user! };
}

it("locks out whoever set the earlier password and lets the owner set a new one", async () => {
  const { attacker, owner, email, planted, user } = await plantedAccount();
  expect(await requireNewPassword(owner as never, user)).toBe(true);
  expect((await attacker.auth.getUser()).error).toBeTruthy();
  expect((await anonymous().auth.signInWithPassword({ email, password: planted })).error?.code).toBe("invalid_credentials");

  const chosen = `Chosen-${crypto.randomUUID()}!`;
  expect((await owner.auth.updateUser({ password: chosen })).error).toBeNull();
  expect((await anonymous().auth.signInWithPassword({ email, password: chosen })).error).toBeNull();
});

it("leaves nobody signed in when the new password page can't be opened", async () => {
  const { attacker, owner, email, planted, user } = await plantedAccount();
  grant.mockResolvedValue(false);
  expect(await requireNewPassword(owner as never, user)).toBe(false);
  for (const client of [attacker, owner]) expect((await client.auth.getUser()).error).toBeTruthy();
  expect((await anonymous().auth.signInWithPassword({ email, password: planted })).error?.code).toBe("invalid_credentials");
});
