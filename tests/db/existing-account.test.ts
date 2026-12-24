import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("next/navigation", async (load) => ({ ...(await load<object>()), redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));
vi.mock("@/lib/features", async (load) => ({ ...(await load<object>()), authEnabled: true, authDemoMode: false }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ allowed: true, remaining: 1 }) }));

import { cleanUsers, makeUser, sql } from "./setup";
import { signupAction } from "@/app/auth/actions";

async function signUp(email: string) {
  const password = `Aa1!${crypto.randomUUID()}`;
  const data = new FormData();
  for (const [name, value] of Object.entries({ displayName: "Test Member", email, phone: "", phoneCountry: "LK", password, confirmPassword: password })) data.set(name, value);
  return signupAction({ status: "idle", message: "" }, data);
}

afterAll(async () => { await cleanUsers(); await sql.end(); });

// The reply depends on how Supabase itself answers a taken address.
describe("signing up on the real sign-in service", () => {
  it("recognises a member", async () => {
    const member = await makeUser();
    expect(await signUp(member.email)).toMatchObject({ existing: true, email: member.email });
  });

  it("recognises a member who only uses Google", async () => {
    const member = await makeUser();
    await sql`UPDATE auth.identities SET provider = 'google', provider_id = ${crypto.randomUUID()} WHERE user_id = ${member.id}`;
    await sql`UPDATE auth.users SET encrypted_password = '', raw_app_meta_data = '{"provider":"google","providers":["google"]}' WHERE id = ${member.id}`;
    expect(await signUp(member.email)).toMatchObject({ existing: true, email: member.email });
  });

  it("leaves a new address to the code email", async () => {
    const email = `db-test-${crypto.randomUUID()}@example.com`;
    try {
      const reply = await signUp(email);
      expect(reply.status).toBe("success");
      expect(reply.existing).toBeUndefined();
      const [user] = await sql`SELECT confirmation_sent_at FROM auth.users WHERE email = ${email}`;
      expect(user.confirmation_sent_at).toBeTruthy();
    } finally {
      await sql`DELETE FROM auth.users WHERE email = ${email}`;
    }
  });
});
