import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { cleanProducts, cleanUsers, makeProduct, makeUser, service, sql } from "./setup";
import { deleteProductAction, deleteProductImageAction } from "@/app/admin/store-actions";
import { deleteStoredFiles, retryStorageCleanup } from "@/lib/storage-cleanup";

const access = vi.hoisted(() => ({ viewer: null as { id: string; email: string } | null }));
vi.mock("@/app/admin/action-helpers", async (original) => ({
  ...(await original<typeof import("@/app/admin/action-helpers")>()),
  viewerWith: async () => access.viewer,
  controlRoomLimit: async () => ({ allowed: true }),
}));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); } }));
vi.spyOn(console, "error").mockImplementation(() => {});

const idle = { status: "idle" as const, message: "" };
const form = (id: string) => { const data = new FormData(); data.set("id", id); return data; };
const bucket = service.storage.from("product-images");
const image = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
const urlOf = (path: string) => bucket.getPublicUrl(path).data.publicUrl;
const uploaded: string[] = [];

const clear = async () => {
  await sql`DELETE FROM site_settings WHERE key LIKE 'cms:%:db-test%'`;
  await cleanProducts();
  if (!uploaded.length) return;
  await bucket.remove(uploaded);
  await sql`DELETE FROM storage_cleanup WHERE path IN ${sql(uploaded)}`;
  uploaded.length = 0;
};
beforeAll(async () => {
  await service.storage.createBucket("product-images", { public: true });
  await clear();
  access.viewer = await makeUser("owner");
});
afterEach(clear);
afterAll(async () => { await cleanUsers(); await sql.end(); });

/** Uploads one photo of a product and lists it there, as the Control Room does. */
async function addPhoto(productId: string, name = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.webp`) {
  const path = `${productId}/${name}`;
  uploaded.push(path);
  expect((await bucket.upload(path, image, { contentType: "image/webp" })).error).toBeNull();
  const [row] = await sql`INSERT INTO product_images (product_id, url, alt_text) VALUES (${productId}, ${urlOf(path)}, 'Tee') RETURNING id`;
  return { id: String(row.id), path };
}
const stored = async (path: string) => {
  const [folder, name] = path.split("/");
  const { data, error } = await bucket.list(folder);
  if (error) throw error;
  return data.some((file) => file.name === name);
};
const queued = async (path: string) => (await sql`SELECT 1 FROM storage_cleanup WHERE path = ${path}`).length === 1;

const unused = "/images/campaign/wide-cutout.webp";
const page = (path: string | null) => ({ en: { "image.hero": path ? urlOf(path) : unused }, si: { "image.hero": path ? urlOf(path) : unused } });
const story = (path: string) => ({ slug: "db-test", image: urlOf(path), width: 1600, height: 1600 });
async function save(key: string, draft: unknown, published: unknown, deleted = false) {
  const value = { version: 1, draft, published, deleted };
  await sql`INSERT INTO site_settings (key, value) VALUES (${key}, ${sql.json(value as never)})
    ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
}

const uses: [string, (path: string) => Promise<void>][] = [
  ["a published page", (path) => save("cms:page:db-test", page(null), page(path))],
  ["a page draft only", (path) => save("cms:page:db-test", page(path), null)],
  ["a published journal cover", (path) => save("cms:post:db-test", story(path), story(path))],
  ["a journal story in the trash, which can be restored", (path) => save("cms:post:db-test", story(path), null, true)],
  ["another product", async (path) => {
    const other = await makeProduct(1);
    await sql`INSERT INTO product_images (product_id, url, alt_text) VALUES (${other.productId}, ${urlOf(path)}, 'Tee')`;
  }],
];

describe("photos the website still uses", () => {
  it.each(uses)("survive deleting the product when used by %s, and unused ones go", async (_name, use) => {
    const { productId } = await makeProduct(1);
    const [kept, spare] = [await addPhoto(productId), await addPhoto(productId)];
    await use(kept.path);

    await expect(deleteProductAction(idle, form(productId))).rejects.toThrow("REDIRECT:/admin/products?deleted=1");
    expect(await sql`SELECT 1 FROM products WHERE id = ${productId}`).toHaveLength(0);
    expect([await stored(kept.path), await stored(spare.path)]).toEqual([true, false]);
    // The daily job must not take it either.
    await retryStorageCleanup(service);
    expect(await stored(kept.path)).toBe(true);
  });

  it.each(uses)("survive deleting one photo when used by %s, and unused ones go", async (_name, use) => {
    const { productId } = await makeProduct(1);
    const [kept, spare] = [await addPhoto(productId), await addPhoto(productId)];
    await use(kept.path);

    for (const photo of [kept, spare]) expect((await deleteProductImageAction(idle, form(photo.id))).status).toBe("success");
    expect(await sql`SELECT 1 FROM product_images WHERE product_id = ${productId}`).toHaveLength(0);
    expect([await stored(kept.path), await stored(spare.path)]).toEqual([true, false]);
    await retryStorageCleanup(service);
    expect(await stored(kept.path)).toBe(true);
  });

  it("are deleted by the daily job once the page stops using them", async () => {
    const { productId } = await makeProduct(1);
    const photo = await addPhoto(productId);
    await save("cms:page:db-test", page(photo.path), page(photo.path));
    await deleteProductImageAction(idle, form(photo.id));
    expect([await stored(photo.path), await queued(photo.path)]).toEqual([true, true]);

    await save("cms:page:db-test", page(null), page(null));
    await retryStorageCleanup(service);
    expect([await stored(photo.path), await queued(photo.path)]).toEqual([false, false]);
  });

  it("are recognised when the web address writes a space as %20", async () => {
    const { productId } = await makeProduct(1);
    const photo = await addPhoto(productId, "black tee.webp");
    expect(urlOf(photo.path)).toContain("black%20tee.webp");
    await save("cms:page:db-test", page(photo.path), page(photo.path));
    await deleteProductImageAction(idle, form(photo.id));
    await retryStorageCleanup(service);
    expect(await stored(photo.path)).toBe(true);
  });

  it("wait in the queue when the check gets no answer", async () => {
    const { productId } = await makeProduct(1);
    const photo = await addPhoto(productId);
    const down = { from: service.from.bind(service), storage: service.storage, rpc: async () => ({ data: null, error: { message: "down" } }) };
    expect(await deleteStoredFiles(down as unknown as typeof service, "product-images", [photo.path])).toBe(false);
    expect([await stored(photo.path), await queued(photo.path)]).toEqual([true, true]);
  });
});
