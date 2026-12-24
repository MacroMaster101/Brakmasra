import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ member: null as null | { id: string; email: string; role: string | null; hasPassword: boolean } }));
const jar = vi.hoisted(() => new Map<string, string>());
const sendEmail = vi.hoisted(() => vi.fn(async (email: { to: string; text: string }) => Boolean(email)));
vi.mock("@/lib/send-email", () => ({ sendEmail }));
const redirected = vi.hoisted(() => vi.fn((to: string) => { throw new Error(`redirect ${to}`); }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({
  getAll: () => [], get: (name: string) => (jar.get(name) ? { value: jar.get(name) } : undefined), set: (name: string, value: string) => void jar.set(name, value), delete: (name: string) => void jar.delete(name),
}) }));
vi.mock("next/navigation", async (load) => ({ ...(await load<object>()), redirect: redirected }));
vi.mock("@/lib/features", async (load) => ({ ...(await load<object>()), authEnabled: true, authDemoMode: false }));
vi.mock("@/lib/member", async (load) => ({ ...(await load<object>()), getCurrentMember: async () => session.member }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ allowed: true, remaining: 1 }) }));

import { cleanProducts, cleanUsers, makeProduct, makeUser, sql } from "./setup";
import { deleteAccountAction } from "@/app/account/delete-action";
import { deleteAccountAsAdminAction } from "@/app/admin/account-actions";
import { listAccounts } from "@/lib/control-room";

const idle = { status: "idle" as const, message: "" };
const form = (values: Record<string, string>) => { const data = new FormData(); for (const [key, value] of Object.entries(values)) data.set(key, value); return data; };
async function signIn(role: string | null, hasPassword = false) {
  const user = await makeUser(role ?? undefined);
  session.member = { ...user, role, hasPassword };
  return user;
}
const exists = async (id: string) => (await sql`SELECT 1 FROM auth.users WHERE id = ${id}`).length === 1;

beforeAll(() => { vi.stubEnv("RECOVERY_SIGNING_SECRET", "a-local-test-secret-of-32-characters"); });
afterEach(async () => {
  jar.clear();
  session.member = null;
  await sql`DELETE FROM orders WHERE public_id LIKE 'DBTEST-DEL-%'`;
  await cleanProducts();
});
afterAll(async () => { await cleanUsers(); await sql.end(); });

describe("deleting an account", () => {
  it("removes the member and their reviews, and keeps their orders unlinked", async () => {
    const { productId } = await makeProduct(1);
    const member = await signIn(null);
    await sql`INSERT INTO reviews (product_id, user_id, author_name, rating, body) VALUES (${productId}, ${member.id}, 'Nimal', 5, 'A very good tee, honestly.')`;
    const publicId = `DBTEST-DEL-${crypto.randomUUID()}`;
    await sql`INSERT INTO orders (public_id, status, currency, subtotal_minor, total_minor, customer_email, customer_user_id)
      VALUES (${publicId}, 'paid', 'LKR', 100, 100, ${member.email}, ${member.id})`;

    expect((await deleteAccountAction(idle, form({ email: "someone@example.com" }))).message).toBe("Type the email address of this account.");
    expect(await exists(member.id)).toBe(true);

    // Knowing the address is not enough: a code goes to its inbox first.
    expect((await deleteAccountAction(idle, form({ email: member.email.toUpperCase() }))).status).toBe("reauth");
    expect(sendEmail.mock.lastCall![0].to).toBe(member.email);
    const code = /\b\d{6}\b/.exec(sendEmail.mock.lastCall![0].text)![0];
    const wrong = code === "000000" ? "000001" : "000000";
    expect(await deleteAccountAction(idle, form({ email: member.email, code: wrong }))).toMatchObject({ status: "error", codeRequired: true });
    expect(await exists(member.id)).toBe(true);

    await expect(deleteAccountAction(idle, form({ email: member.email, code }))).rejects.toThrow("redirect /login?accountDeleted=1");
    expect(await exists(member.id)).toBe(false);
    expect(await sql`SELECT 1 FROM reviews WHERE product_id = ${productId}`).toHaveLength(0);
    const [order] = await sql`SELECT customer_user_id, status FROM orders WHERE public_id = ${publicId}`;
    expect(order).toMatchObject({ customer_user_id: null, status: "paid" });
  });

  it("needs the right password on accounts that have one", async () => {
    const member = await signIn(null, true);
    expect((await deleteAccountAction(idle, form({ email: member.email }))).message).toBe("Enter your current password.");
    expect((await deleteAccountAction(idle, form({ currentPassword: "not-the-password" }))).message).toBe("Your current password is incorrect.");
    expect(await exists(member.id)).toBe(true);
  });

  it("keeps staff accounts, even when the session's role is out of date", async () => {
    const staff = await signIn("staff");
    expect((await deleteAccountAction(idle, form({ email: staff.email }))).status).toBe("error");
    session.member!.role = null;
    expect((await deleteAccountAction(idle, form({ email: staff.email }))).status).toBe("reauth");
    const code = /\b\d{6}\b/.exec(sendEmail.mock.lastCall![0].text)![0];
    expect((await deleteAccountAction(idle, form({ email: staff.email, code }))).message).toContain("team role");
    expect(await exists(staff.id)).toBe(true);
  });

  it("lets only Web Dev delete someone else, and logs it without their email", async () => {
    const member = await makeUser();
    const staff = await makeUser("staff");
    await signIn("owner");
    expect((await deleteAccountAsAdminAction(idle, form({ id: member.id }))).status).toBe("error");
    expect(await exists(member.id)).toBe(true);

    const dev = await signIn("web_dev");
    expect((await deleteAccountAsAdminAction(idle, form({ id: dev.id }))).status).toBe("error");
    expect((await deleteAccountAsAdminAction(idle, form({ id: staff.id }))).status).toBe("error");
    expect(await exists(staff.id)).toBe(true);

    expect((await listAccounts())?.accounts.some((account) => account.id === member.id && account.lastSignIn === null && account.password && !account.google)).toBe(true);
    expect(await deleteAccountAsAdminAction(idle, form({ id: member.id }))).toMatchObject({ status: "success" });
    expect(await exists(member.id)).toBe(false);
    const [log] = await sql`SELECT outcome, metadata FROM admin_audit_logs WHERE action = 'account.delete' AND entity_id = ${member.id}`;
    expect(log.outcome).toBe("done");
    expect(JSON.stringify(log.metadata)).not.toContain(member.email);
  });
});
