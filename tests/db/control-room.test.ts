import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { cleanProducts, cleanUsers, makeProduct, makeUser, service, sql } from "./setup";
import { audited, refused } from "@/app/admin/action-helpers";
import { products as starterProducts } from "@/data/products";
import { avatarPathFor } from "@/lib/avatar";
import { messageActivity, orderActivity, productSalesActivity, recentAuditLogs, subscriberActivity } from "@/lib/control-room";
import { deleteStoredFiles, retryStorageCleanup } from "@/lib/storage-cleanup";
import { listAdminProducts, listProductChoices } from "@/lib/store-admin";
import { getCatalog } from "@/lib/store";

vi.spyOn(console, "error").mockImplementation(() => {});

const clearRows = async () => {
  await cleanProducts();
  await sql`DELETE FROM orders WHERE public_id LIKE 'DBTEST-%'`;
  await sql`DELETE FROM newsletter_subscribers WHERE email LIKE 'db-test-%'`;
  await sql`DELETE FROM contact_messages WHERE email LIKE 'db-test-%'`;
};
beforeAll(clearRows);
afterEach(clearRows);
afterAll(async () => { await cleanUsers(); await sql.end(); });

const total = (points: { value: number }[] | null | undefined) => points?.reduce((sum, point) => sum + point.value, 0) ?? NaN;

describe("dashboard totals", () => {
  it.each([1_000, 1_001, 5_001])("counts every one of %i rows", async (rows) => {
    const product = await makeProduct(1);
    const before = { orders: await orderActivity(), signups: await subscriberActivity(), messages: await messageActivity() };
    await sql`INSERT INTO orders (public_id, status, currency, subtotal_minor, total_minor, customer_email, created_at)
      SELECT 'DBTEST-' || n, 'paid', 'LKR', 100, 100, 'db-test@example.com', now() - interval '2 days' FROM generate_series(1, ${rows}::int) n`;
    await sql`INSERT INTO order_items (order_id, variant_id, product_name, variant_label, quantity, unit_price_minor)
      SELECT id, ${product.variantId}, 'DB Test Tee', 'M', 1, 100 FROM orders WHERE public_id LIKE 'DBTEST-%'`;
    await sql`INSERT INTO newsletter_subscribers (email, consented_at) SELECT 'db-test-' || n || '@example.com', now() - interval '2 days' FROM generate_series(1, ${rows}::int) n`;
    await sql`INSERT INTO contact_messages (name, email, topic, message, created_at)
      SELECT 'Test', 'db-test-' || n || '@example.com', 'Other', 'A test message.', now() - interval '2 days' FROM generate_series(1, ${rows}::int) n`;

    const activity = await orderActivity();
    expect(total(activity?.orders) - total(before.orders?.orders)).toBe(rows);
    expect(total(activity?.revenueMinor) - total(before.orders?.revenueMinor)).toBe(rows * 100);
    expect(total(await subscriberActivity()) - total(before.signups)).toBe(rows);
    expect(total(await messageActivity()) - total(before.messages)).toBe(rows);
    expect((await productSalesActivity())?.find((sale) => sale.productId === product.productId)?.quantity).toBe(rows);
  });
});

describe("the catalogue past 200 products", () => {
  it("lists every active product in the shop and the Control Room", async () => {
    const [{ n: active }] = await sql`SELECT count(*)::int AS n FROM products WHERE status = 'active'`;
    await sql`INSERT INTO products (slug, name, description, currency, price_minor, care, status, position)
      SELECT 'db-test-many-' || n, 'DB Test ' || n, 'One of many test products.', 'LKR', 1000, '{}', 'active', 50 FROM generate_series(1, 450) n`;
    const catalog = await getCatalog();
    expect(catalog).toHaveLength(active + 450);
    expect(new Set(catalog.map((product) => product.id)).size).toBe(catalog.length);
    expect(catalog.some((product) => product.slug === "db-test-many-450")).toBe(true);
    expect((await getCatalog()).map((product) => product.id)).toEqual(catalog.map((product) => product.id));
    const [{ n: all }] = await sql`SELECT count(*)::int AS n FROM products`;
    expect(await listAdminProducts()).toHaveLength(all);
    expect(await listProductChoices()).toHaveLength(all);
  });
});

describe("subscriber export", () => {
  it("includes all 20,001 rows even when they share a time, and only confirmed ones for mailing", async () => {
    const [{ n: existing }] = await sql`SELECT count(*)::int AS n FROM newsletter_subscribers`;
    const [{ n: confirmed }] = await sql`SELECT count(*)::int AS n FROM newsletter_subscribers WHERE status = 'active'`;
    await sql`INSERT INTO newsletter_subscribers (email, consented_at, status)
      SELECT 'db-test-' || n || '@example.com', '2026-01-01T00:00:00Z', CASE WHEN n <= 7 THEN 'active' ELSE 'pending' END FROM generate_series(1, 20001) n`;
    const owner = await makeUser("owner");
    const get = (list: string) => service.rpc("admin_export_subscribers", { p_actor_id: owner.id, p_actor_email: owner.email, p_list: list });
    const all = (await get("all")).data;
    expect(all.count).toBe(existing + 20_001);
    expect(new Set(all.rows.map(([email]: string[]) => email)).size).toBe(all.count);
    expect((await get("confirmed")).data.count).toBe(confirmed + 7);
    const logs = await sql`SELECT metadata FROM admin_audit_logs WHERE action = 'subscriber.export' AND metadata->>'actor_email' = ${owner.email}`;
    expect(logs.map((log) => Number(log.metadata.rows)).sort((a, b) => a - b)).toEqual([confirmed + 7, existing + 20_001]);
  });
});

describe("starter import", () => {
  const rows = starterProducts.slice(0, 3).map((product, position) => ({
    product: { id: product.id, slug: `db-test-${product.slug}`, name: product.name, description: product.description, currency: product.currency, price_minor: product.price, care: product.care, si_care: [], position, coming_soon: false, featured: false },
    variants: [{ sku: `db-test-${position}`, size: "M", color: "Black", inventory: 2 }],
    images: [{ url: "/images/x.webp", alt_text: "Tee" }],
  }));
  const UNDO = new Error("undo");

  it("imports everything or nothing, and can be tried again after a failure", async () => {
    await sql.begin(async (tx) => {
      // Rolled back at the end, so the local products stay.
      await tx`DELETE FROM payment_events`; await tx`DELETE FROM order_items`; await tx`DELETE FROM products`;
      const load = (value: unknown) => tx`SELECT admin_import_products(${crypto.randomUUID()}::uuid, 'db-test@example.com', ${tx.json(value as never)}) AS outcome`;
      const count = async () => (await tx`SELECT count(*)::int AS n FROM products`)[0].n;

      const broken = structuredClone(rows);
      broken[2].variants[0].sku = broken[0].variants[0].sku;
      await expect(tx.savepoint(() => load(broken).then((result) => result))).rejects.toBeTruthy();
      await tx.savepoint(async () => { expect(await count()).toBe(0); });

      expect((await load(rows))[0].outcome).toBe("imported");
      expect(await count()).toBe(3);
      expect((await tx`SELECT id FROM products ORDER BY position`).map((row) => row.id)).toEqual(rows.map((row) => row.product.id));
      expect((await load(rows))[0].outcome).toBe("not_empty");
      throw UNDO;
    }).catch((error) => { if (error !== UNDO) throw error; });
  });

  it("never replaces a catalogue that already has products", async () => {
    const { data } = await service.rpc("admin_import_products", { p_actor_id: crypto.randomUUID(), p_actor_email: "db-test@example.com", p_products: rows });
    expect(data).toBe("not_empty");
  });
});

describe("staff changes", () => {
  it("lets only one of two overlapping role changes through and records it", async () => {
    const [webDev, owner, target] = [await makeUser("web_dev"), await makeUser("owner"), await makeUser()];
    const change = (actor: string, role: string | null, expected: string | null) => service.rpc("admin_change_role", { p_actor: actor, p_target: target.id, p_expected: expected, p_role: role });
    const answers = await Promise.all([change(webDev.id, "owner", null), change(owner.id, "staff", null)]);
    expect(answers.map(({ data }) => data.outcome).sort()).toEqual(["changed", "stale"]);
    const logs = await sql`SELECT metadata FROM admin_audit_logs WHERE action = 'role.change' AND entity_id = ${target.id}`;
    const { data: after } = await service.auth.admin.getUserById(target.id);
    expect(logs).toHaveLength(1);
    expect(logs[0].metadata.to).toBe(after.user!.app_metadata.role);
  });

  it("checks the actor's role at the moment of the change", async () => {
    const [webDev, owner, target] = [await makeUser("web_dev"), await makeUser("owner"), await makeUser()];
    await service.rpc("admin_change_role", { p_actor: webDev.id, p_target: owner.id, p_expected: "owner", p_role: null });
    const { data } = await service.rpc("admin_change_role", { p_actor: owner.id, p_target: target.id, p_expected: null, p_role: "staff" });
    expect(data.outcome).toBe("forbidden");
  });

  it("refuses stale order edits and steps that skip the payment provider", async () => {
    const staff = await makeUser("staff");
    await sql`INSERT INTO orders (public_id, status, currency, subtotal_minor, total_minor, customer_email, payment_provider)
      VALUES ('DBTEST-ONLINE', 'pending', 'LKR', 100, 100, 'db-test@example.com', 'stripe'), ('DBTEST-OFFLINE', 'pending', 'LKR', 100, 100, 'db-test@example.com', NULL)`;
    const read = async (id: string) => (await service.from("orders").select("updated_at, status, admin_note").eq("public_id", id).single()).data!;
    const edit = async (id: string, status: string, revision: string, note: string | null = null) => (await service.rpc("admin_update_order", {
      p_actor_id: staff.id, p_actor_email: staff.email, p_public_id: id, p_revision: revision, p_status: status, p_tracking_number: null, p_admin_note: note,
    })).data;

    const online = await read("DBTEST-ONLINE");
    expect(await edit("DBTEST-ONLINE", "paid", online.updated_at)).toBe("not_allowed");
    const offline = await read("DBTEST-OFFLINE");
    const both = await Promise.all([edit("DBTEST-OFFLINE", "paid", offline.updated_at, "first"), edit("DBTEST-OFFLINE", "paid", offline.updated_at, "second")]);
    expect(both.sort()).toEqual(["stale", "updated"]);
    expect(await edit("DBTEST-OFFLINE", "fulfilled", (await read("DBTEST-OFFLINE")).updated_at)).toBe("updated");
    expect(await edit("DBTEST-OFFLINE", "pending", (await read("DBTEST-OFFLINE")).updated_at)).toBe("not_allowed");
    const logs = await sql`SELECT metadata->>'to' AS status FROM admin_audit_logs WHERE entity_id = 'DBTEST-OFFLINE' ORDER BY id`;
    expect(logs.map((log) => log.status)).toEqual(["paid", "fulfilled"]);
  });

  it("records a change before it happens and keeps an unanswered one open", async () => {
    const viewer = await makeUser("staff");
    const seen: unknown[] = [];
    const outcome = async () => (await sql`SELECT outcome, entity_id FROM admin_audit_logs WHERE metadata->>'actor_email' = ${viewer.email} ORDER BY id`).map((row) => `${row.entity_id}:${row.outcome}`);
    await audited(viewer, "product.create", "product", "new", {}, async (note) => {
      seen.push(await outcome());
      note({ entityId: "made" });
      return { status: "success", message: "" };
    });
    await audited(viewer, "product.delete", "product", "kept", {}, async () => refused({ code: "23503" }, { status: "error", message: "" }));
    await expect(audited(viewer, "product.delete", "product", "lost", {}, async () => refused({ code: "" }, { status: "error", message: "" }))).rejects.toThrow();
    expect(seen).toEqual([["new:started"]]);
    expect(await outcome()).toEqual(["made:done", "kept:failed", "lost:started"]);
    const shown = (await recentAuditLogs(50))!.filter((entry) => entry.actorEmail === viewer.email);
    expect(shown.map((entry) => [entry.entityId, entry.unconfirmed])).toEqual([["lost", true], ["made", false]]);
  });
});

describe("profile photo files", () => {
  const bucket = service.storage.from("avatars");
  const photo = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
  const exists = async (path: string) => (await bucket.list(path.split("/")[0])).data?.some((file) => path.endsWith(file.name)) ?? false;

  it("queues exactly the replaced photo and deletes it on the next run if the first delete failed", async () => {
    await service.storage.createBucket("avatars", { public: true });
    const user = await makeUser();
    const [first, second] = [avatarPathFor(user.id), avatarPathFor(user.id, Date.now() + 1)];
    for (const path of [first, second]) expect((await bucket.upload(path, photo, { contentType: "image/webp" })).error).toBeNull();
    const point = (path: string | null) => service.rpc("set_avatar_path", { p_user_id: user.id, p_path: path });

    expect((await point(first)).error).toBeNull();
    expect((await point(second)).data).toBe(first);
    expect(await exists(first)).toBe(true);
    await retryStorageCleanup(service);
    expect(await exists(first)).toBe(false);
    expect(await exists(second)).toBe(true);

    expect((await point(null)).data).toBe(second);
    expect(await deleteStoredFiles(service, "avatars", [second])).toBe(true);
    expect(await exists(second)).toBe(false);
    expect((await sql`SELECT count(*)::int AS n FROM storage_cleanup WHERE path IN (${first}, ${second})`)[0].n).toBe(0);
  });
});

describe("product photo files", () => {
  it("removes photos a deleted product left behind, once storage answers, and keeps any still in use", async () => {
    await service.storage.createBucket("product-images", { public: true });
    const bucket = service.storage.from("product-images");
    const photo = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
    const kept = await makeProduct(1);
    const gone = crypto.randomUUID();
    const name = (folder: string, random: string) => `${folder}/${Date.now()}-${random}.webp`;
    const paths = { left: name(gone, "aaaaaaaa"), shown: name(gone, "bbbbbbbb"), live: name(kept.productId, "cccccccc"), other: `${gone}/notes.webp` };
    for (const path of Object.values(paths)) expect((await bucket.upload(path, photo, { contentType: "image/webp" })).error).toBeNull();
    const found = async () => {
      const files = [...(await bucket.list(gone)).data!.map((file) => `${gone}/${file.name}`), ...(await bucket.list(kept.productId)).data!.map((file) => `${kept.productId}/${file.name}`)];
      return Object.entries(paths).filter(([, path]) => files.includes(path)).map(([key]) => key);
    };
    try {
      await sql`INSERT INTO product_images (product_id, url, alt_text) VALUES (${kept.productId}, ${`https://example.com/${paths.shown}`}, 'Tee')`;
      // Too new: an upload may still be on its way to its product.
      await retryStorageCleanup(service);
      expect(await found()).toEqual(["left", "shown", "live", "other"]);

      await sql`UPDATE storage.objects SET created_at = now() - interval '2 hours' WHERE name IN ${sql(Object.values(paths))}`;
      const down = { ...service, rpc: service.rpc.bind(service), from: service.from.bind(service), storage: { from: () => ({ remove: async () => ({ data: null, error: { message: "down" } }) }) } };
      await retryStorageCleanup(down as unknown as typeof service);
      expect(await found()).toEqual(["left", "shown", "live", "other"]);
      await retryStorageCleanup(service);
      expect(await found()).toEqual(["shown", "live", "other"]);
    } finally {
      await bucket.remove(Object.values(paths));
      await sql`DELETE FROM storage_cleanup WHERE path IN ${sql(Object.values(paths))}`;
    }
  });
});
