import { readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";

import { cleanUsers, makeUser, service, sql } from "./setup";

afterAll(async () => { await cleanUsers(); await sql.end(); });

const flag = async (id: string) => (await sql`SELECT raw_app_meta_data AS meta FROM auth.users WHERE id = ${id}`)[0].meta;

it("marks only accounts without an email sign-in that do have a password, and keeps their role", async () => {
  const update = readFileSync("supabase/migrations/20261223000200_password_set_after_reset.sql", "utf8");
  const [reset, googleOnly, email] = [await makeUser("supporter"), await makeUser(), await makeUser()];
  await sql`DELETE FROM auth.identities WHERE user_id IN (${reset.id}, ${googleOnly.id})`;
  await sql`UPDATE auth.users SET encrypted_password = '' WHERE id = ${googleOnly.id}`;
  await sql.unsafe(update);
  expect(await flag(reset.id)).toMatchObject({ password_set: true, role: "supporter" });
  expect((await flag(googleOnly.id)).password_set).toBeUndefined();
  expect((await flag(email.id)).password_set).toBeUndefined();
});

it("keeps the rest of the account's server data when the site records a password", async () => {
  const user = await makeUser("supporter");
  await service.auth.admin.updateUserById(user.id, { app_metadata: { password_set: true } });
  expect(await flag(user.id)).toMatchObject({ password_set: true, role: "supporter" });
});
